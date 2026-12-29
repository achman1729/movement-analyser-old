/**
 * Purpose: Settings for the documentation page: its name, its menu and its links.
 * How it works: Every Markdown file in the pages folder becomes a page. A page shows up in the menu
 * once it has a line in `sidebar` below. A link to a page that doesn't exist stops the build.
 */
import taskLists from 'markdown-it-task-lists'
import { defineConfig } from 'vitepress'

const REPOSITORY = 'https://github.com/achman1729/movement-analyser'

export default defineConfig({
  title: 'Movement analyser',
  description: 'Plans and guides for a web app that analyses your squat from a video.',
  lang: 'en-AU',
  // The page lives at achman1729.github.io/movement-analyser/, not at the top of that address.
  base: '/movement-analyser/',
  head: [['link', { rel: 'icon', type: 'image/svg+xml', href: '/movement-analyser/icon.svg' }]],
  srcDir: 'pages',
  cleanUrls: true,
  // The date of the last commit that changed the file.
  lastUpdated: true,
  // Turns "- [ ]" and "- [x]" into checkboxes.
  markdown: { config: (md) => void md.use(taskLists) },
  // The guides hold whole files of code, so their pages are larger than Vite would like.
  vite: { build: { chunkSizeWarningLimit: 2000 } },

  themeConfig: {
    logo: '/icon.svg',
    nav: [
      { text: 'Build plan', link: '/build-plan' },
      { text: 'Release plan', link: '/release-plan' },
      { text: 'Guides', link: '/week-1', activeMatch: '/week-' },
    ],
    sidebar: [
      {
        text: 'Plans',
        items: [
          { text: 'Build plan', link: '/build-plan' },
          { text: 'Release plan', link: '/release-plan' },
        ],
      },
      {
        text: 'Step-by-step guides',
        items: [
          { text: 'Week 1: Epics 1 and 2', link: '/week-1' },
          { text: 'Week 2: Epics 3 to 5', link: '/week-2' },
          { text: 'Week 3: Epics 5 to 7', link: '/week-3' },
        ],
      },
    ],
    outline: { level: [2, 3], label: 'On this page' },
    // Such as "29 Dec 2026", as set by `lang` above.
    lastUpdated: { formatOptions: { dateStyle: 'medium', forceLocale: true } },
    search: { provider: 'local' },
    editLink: {
      pattern: `${REPOSITORY}/edit/docs/pages/:path`,
      text: 'Edit this page on GitHub',
    },
    socialLinks: [{ icon: 'github', link: REPOSITORY }],
    notFound: {
      title: 'Page not found',
      quote: 'There is no page at this address.',
      linkText: 'Go to the start page',
    },
  },
})
