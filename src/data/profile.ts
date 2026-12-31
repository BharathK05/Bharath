/** All site content lives here. Edit this file to update the page. */

export type Link = { label: string; href: string };

export type Entry = {
  name: string;
  /** Follows the name in grey. */
  note: string;
  /** Right-hand column. Dates are MM YYYY, the month it started or was published. */
  aside?: string;
  /** Makes the whole row a link. Such a row does not expand. */
  href?: string;
  /** Any of these makes the row expandable. */
  details?: string[];
  /** Tools for a project, venue for a paper. */
  tags?: string[];
  links?: Link[];
};

export type Section = { title: string; entries: Entry[] };

export const profile = {
  name: 'Bharath Kalimuthu',
  intro:
    'I build AI systems and apps, and I love taking them from first sketch to launch.',
  location: 'Chennai, India',
  /** Footer, one line each. */
  credit: ['Built and designed by Bharath.', 'All rights reserved. ©'],
  photo: '/portrait.webp',
  photoAlt: 'Bharath taking a mirror photo, wearing a dark jacket',
  study: { name: 'Computer Science', note: 'final-year undergraduate at SRM' },
  about: [
    'I learn by building. So far: an app on the App Store, a tool that answers questions from PDFs, and a pipeline that cleans up underwater audio.',
    'Next up, Optum.',
  ],
};

export const sections: Section[] = [
  {
    title: 'Work',
    entries: [{ name: 'Optum', note: 'Technology Development Program', aside: 'Upcoming' }],
  },
  {
    title: 'Intern',
    entries: [
      {
        name: 'Infosys',
        note: 'iOS App Developer Intern',
        aside: '03 2026',
        details: [
          'Built and shipped a hospital management app. We placed 3rd of 10 teams and helped cut delivery delays by 20%.',
        ],
        tags: ['Swift', 'SwiftUI', 'Jira'],
      },
      {
        name: 'SSN College of Engineering',
        note: 'Research Intern',
        aside: '06 2024',
        details: [
          'June to July 2024. Built a Python pipeline that pulls cleaner signals out of noisy underwater audio.',
        ],
        tags: ['Python', 'NumPy', 'Matplotlib'],
      },
      {
        name: 'AutoSys Engineering',
        note: 'AutoCAD Intern',
        aside: '12 2023',
        details: [
          'December 2023 to January 2024. Made engineering drawings for Reliance Group projects, getting faster and more accurate along the way.',
        ],
        tags: ['AutoCAD', 'Technical drafting'],
      },
    ],
  },
  {
    title: 'Projects',
    entries: [
      {
        name: 'DialysisOne',
        note: 'an app for dialysis patients',
        details: [
          'Built to make a demanding routine easier for dialysis patients. I took it from first sketch to the App Store.',
        ],
        tags: ['Swift', 'UIKit', 'App Store Connect'],
        links: [
          { label: 'Visit the site', href: 'https://dialysisone.vercel.app/' },
          { label: 'Source', href: 'https://github.com/BharathK05/Dialysis-One-App' },
        ],
      },
      {
        name: 'DocuMindAI',
        note: 'ask questions of complex PDFs',
        details: [
          'Ask a long PDF a question in plain language and get an answer straight from the source.',
        ],
        tags: ['Python', 'Gemini', 'LangChain', 'ChromaDB', 'Gradio'],
        links: [
          { label: 'Try the demo', href: 'https://documind-bharath.vercel.app/' },
          { label: 'Source', href: 'https://github.com/BharathK05/DocuMindAI' },
        ],
      },
      {
        name: 'Sentiment Analysis',
        note: 'a fine-tuned RoBERTa classifier',
        details: [
          'Reads sentiment better than the baseline models, with a full evaluation pipeline to back it up.',
        ],
        tags: ['Python', 'Hugging Face Transformers', 'RoBERTa'],
        links: [
          { label: 'Source', href: 'https://github.com/BharathK05/Sentiment-Analysis-with-RoBERTa-Model' },
        ],
      },
      {
        name: 'LlamaIndex',
        note: 'a merged open source documentation fix',
        details: [
          'Improved the contributor docs. Reviewed, approved and merged by the maintainers.',
        ],
      },
    ],
  },
  {
    title: 'Publications',
    entries: [
      {
        name: 'Underwater Image Restoration',
        note: 'guided by physics',
        aside: '04 2026',
        details: [
          'One network that restores underwater photos and recognises what is in them, guided by the physics of light in water.',
          '“Spectral–Spatial Physics-Constrained Deep Neural Networks for Underwater Image Restoration and Semantic Perception”',
        ],
        tags: ['Co-author', 'IEEE RAEEUCCI 2026'],
        links: [{ label: 'Read on IEEE', href: 'https://doi.org/10.1109/raeeucci67649.2026.11504743' }],
      },
      {
        name: 'Drone Detection',
        note: 'deep learning for safer skies',
        aside: '10 2025',
        details: [
          'Spots drones in camera images and sends an alert in real time.',
          '“Automatic Drone Detection System: Deep Learning Approach”',
        ],
        tags: ['Co-author', 'Springer, Micro-Electronics and Telecommunication Engineering'],
        links: [{ label: 'Read on Springer', href: 'https://doi.org/10.1007/978-981-96-6515-0_50' }],
      },
    ],
  },
  {
    title: 'Skills',
    entries: [
      { name: 'Languages', note: 'Python, Swift, JavaScript, TypeScript, SQL' },
      { name: 'AI Frameworks', note: 'PyTorch, Scikit-learn, Hugging Face, LangChain, Anthropic SDK, Gradio, custom agent harness' },
      { name: 'Data', note: 'NumPy, Pandas, Matplotlib, ChromaDB' },
      { name: 'iOS Development', note: 'SwiftUI, UIKit, Core ML, Xcode, TestFlight' },
      {
        name: 'Tools and Platforms',
        note: 'OpenAI API, Gemini API, AWS, Firebase, Supabase, n8n, Git, Jira, Figma, AutoCAD, Claude Code',
      },
    ],
  },
  {
    title: 'Outside',
    entries: [
      { name: 'Piano', note: 'Trinity College London certified' },
      { name: 'Formula 1', note: 'the same love of timing' },
    ],
  },
];

export const reach: Section = {
  title: 'Reach me',
  entries: [
    { name: 'X', note: '@Bhrthx__', href: 'https://x.com/Bhrthx__' },
    { name: 'LinkedIn', note: 'bharathk0611', href: 'https://www.linkedin.com/in/bharathk0611' },
    { name: 'GitHub', note: '@BharathK05', href: 'https://github.com/BharathK05' },
  ],
};
