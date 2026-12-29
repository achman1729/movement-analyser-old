# Movement analyser docs

This branch holds the documentation page: <https://achman1729.github.io/movement-analyser/>

It has its own history and is never merged into another branch. A change to a document therefore never shows up between the app's commits.

## Change a page

**On GitHub:** press **Edit this page on GitHub** at the bottom of a page, change the text, and commit to the `docs` branch.

**On your laptop:** the branch gets a folder of its own, next to the app's. Do this once, in the `movement-analyser` folder:

```bash
git fetch origin
git worktree add ../movement-analyser-docs docs
```

From then on, work in the `movement-analyser-docs` folder. Pull first, because the branch can also change on GitHub:

```bash
git pull
```

Then change a file in `pages`, commit and push:

```bash
git add .
git commit -m "Tick off Epic 1"
git push
```

Either way, the page updates itself within a few minutes. The [Actions tab](https://github.com/achman1729/movement-analyser/actions/workflows/publish.yml) shows how far it is.

To tick off a feature in the build plan, change its `[ ]` to `[x]`.

## See it before you push

In the `movement-analyser-docs` folder:

```bash
pnpm install
pnpm dev
```

Open the address it prints. The page follows every time you save a file.

## Add a page

1. Create a Markdown file in `pages`, such as `pages/epic-5.md`.
2. Add a line for it to `sidebar` in `.vitepress/config.ts`, so it shows up in the menu.

Link to other pages by their file, as in `[build plan](./build-plan.md)`. That works on the page and on GitHub.

## What is where

| Where | What it holds |
| --- | --- |
| `pages` | The documents, one Markdown file each |
| `pages/drawings` | The drawings, as SVG files with their words as plain text |
| `pages/public` | The icon, and the picture on the home page |
| `.vitepress/config.ts` | The name, the menu and the links |
| `.vitepress/theme` | The colours, and a few sizes |
| `.github/workflows/publish.yml` | Publishes every push to this branch |

## If something goes wrong

| What you see | What to do |
| --- | --- |
| `git push` says `rejected` | The branch changed on GitHub in the meantime. Run `git pull --rebase`, then push again. |
| The `build` job says `Found dead link` | A page links to a file that doesn't exist. The message names both. The last version stays online until you fix it. |
| The `publish` job says `Branch "docs" is not allowed to deploy` | In the repository's **Settings › Environments › github-pages**, add `docs` under **Deployment branches and tags**. |
| The `publish` job says `Ensure GitHub Pages has been enabled` | In **Settings › Pages**, set **Source** to **GitHub Actions**. |
| The whole page is gone | GitHub's free plan has no pages for private repositories. Make the repository public again and repeat the row above. |
