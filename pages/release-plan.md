# Release plan


`release` holds finished epics only. Every feature gets its own branch and goes into its epic’s branch. When the epic is finished, it goes into `release` as one merge, with the epic’s name as its title and the release notes below it.

Every command was rehearsed on a copy of your repository as it was on 29 December 2026, with a local stand-in for GitHub. Step 1 will be the first real pull request.

## How it works

![Features go into their epic, and only finished epics go into release](./drawings/release.svg)

| Branch | Starts from | Goes into |
| --- | --- | --- |
| `feature/…` | Its epic’s branch | Its epic’s branch, squashed into one commit |
| `epic/…` | `release` | `release`, as a merge, when the epic is finished |
| `release` | Your first commit, `d5207ee` | Nowhere. It gets one merge for each finished epic. |
| `main` | Your first commit, `d5207ee` | Nowhere. After each epic it’s moved up to `release`, so visitors see the last finished epic. |
| `docs` | Nothing: it has its own history | Nowhere. It holds the documentation page, and every push updates the page. |

Three rules keep this working:

- **Merge an epic only when it’s finished.** All its features are in, and it passes its done-when check in the [build plan](./build-plan.md#schedule).
- **Squash a feature, but never an epic.** A feature becomes one commit. An epic keeps its commits, so you can still see which features it had.
- **Commit only on feature branches.** Even a bug in a finished epic goes into the epic you’re working on, on a branch such as `feature/fix-replay`.

## Names and versions

Name a branch after its title in the build plan, in lower case, with dashes and without “the” or “a”. The feature “Scaffold the repo” becomes `feature/scaffold-repo`. Shorten a long title.

The middle number of a version is the epic’s number:

| Epic | Branch | Version |
| --- | --- | --- |
| Epic 1: Setup app, with Epic 2: Draw skeleton on a canvas over the video | `epic/setup-app-and-draw-skeleton` | `v0.2.0` |
| Epic 3: Analyse the whole video, with Epic 4: Replay and save the set | `epic/analyse-and-replay-video` | `v0.4.0` |
| Epic 5: Test in real browsers | `epic/test-in-real-browsers` | `v0.5.0` |
| Epic 6: Measure the joint angles | `epic/measure-joint-angles` | `v0.6.0` |
| Epic 7: Check the knee angle by hand | `epic/check-knee-angle` | `v0.7.0` |
| Epic 8: Count and measure reps | `epic/count-and-measure-reps` | `v0.8.0` |
| Epic 9: Check squat form | `epic/check-squat-form` | `v0.9.0` |
| Epic 10: Take it to the gym | `epic/take-it-to-gym` | `v0.10.0` |

The first four epics share a merge in pairs, because your commits on `main` hold two epics each. From Epic 5 on, every epic gets its own.

`v1.0.0` is for the finished version 1, once every target in the build plan is met.

## Before you start

Run everything in the terminal, in your `movement-analyser` folder. Steps 1 and 2 don’t change your files, so you can do them in the middle of something else.

You need `gh` 2.107.0 or later. Your repository uses SHA-256, and [that version](https://github.com/cli/cli/releases/tag/v2.107.0) added support for it:

```bash
brew upgrade gh
gh --version
```

Then make sure that Epics 1 to 4 really are finished. Git can’t show whether you’ve tried the app on your phone (Epic 2) and timed the three models (Epic 3). If one of those is still open, do it first.

## Step 1: Merge Epics 1 and 2

Your commit `4421551` holds both epics. The branch starts one commit later, at `7d01a38`, because GitHub’s checks can’t pass without it: `actions/checkout@v5` can’t read a SHA-256 repository, and that commit changes it to v6.

```bash
git fetch origin
git branch epic/setup-app-and-draw-skeleton 7d01a380f10de8008d66832d479eda134a9635af6dc36668d3e8ea8f3a66cda0
git push -u origin epic/setup-app-and-draw-skeleton
```

Open the pull request. Its title lists only the epics, and the notes say what they brought:

```bash
gh pr create --base release --head epic/setup-app-and-draw-skeleton --title "Epic 1: Setup app + Epic 2: Draw skeleton on a canvas over the video" --body-file - <<'EOF'
## Epic 1: Setup app

- **Scaffold the repo:** Vite, React, TypeScript, ESLint, Prettier and Vitest. GitHub runs the checks and 12 unit tests after every push.
- **Download the pose models:** one command fetches the Lite, Full and Heavy model.

## Epic 2: Draw skeleton on a canvas over the video

- **Run Pose Landmarker on the paused frame:** pause a video anywhere, and the app finds your joints. The video never leaves your device.
- **Draw the skeleton on a canvas over the video:** it lies on top of the picture, with the knee and hip angle on the side facing the camera.
- **Check it on your phone:** the page also opens on a phone in the same Wi-Fi.

## Known limits

- It looks at one paused frame at a time, and the angles aren't smoothed.
EOF
```

On GitHub, the pull request should show 2 commits and 29 changed files. Merge it and publish the notes:

```bash
epic=epic/setup-app-and-draw-skeleton
version=v0.2.0

title=$(gh pr view $epic --json title --jq .title)
notes=$(gh pr view $epic --json body --jq .body)
gh pr checks $epic --watch &&
  gh pr merge $epic --merge --subject "$title" --body "$notes" &&
  gh release create $version --target release --title "$title" --notes "$notes"
```

This waits for GitHub’s checks, merges the epics into `release`, and publishes the same notes on your [Releases page](https://github.com/achman1729/movement-analyser/releases). If a check fails, it stops there and merges nothing.

## Step 2: Merge Epics 3 and 4

They end at `4c81d4d`, the commit that adds the drawn test clip. The first browser tests come along, because they’re in the same commits. Epic 5 still gets its own merge, once Safari is checked too.

```bash
git branch epic/analyse-and-replay-video 4c81d4da7c813548d6ae1677cecc898965921106aa67b1675c2cf50c84ed0b7a
git push -u origin epic/analyse-and-replay-video
```

Open the pull request:

```bash
gh pr create --base release --head epic/analyse-and-replay-video --title "Epic 3: Analyse the whole video + Epic 4: Replay and save the set" --body-file - <<'EOF'
## Epic 3: Analyse the whole video

- **Read every frame:** analyse a whole set at 30 or 60 frames per second, with a progress bar and a Cancel button.
- **Move detection into a Web Worker:** the page keeps responding while the model works.
- **Add a model switch and a timing panel:** choose Lite, Full or Heavy, and see how long each part took.

## Epic 4: Replay and save the set

- **Save the joints:** the joints of every frame go into a JSON file.
- **Replay with the skeleton:** the skeleton and the angles follow the video, frame by frame.
- **Trace the back line:** filmed from the side, the app also draws the line of your back.

Material UI now does the styling, so there is no CSS file any more. There are 31 unit tests, and 3 browser tests that use a drawn figure.

## Known limits

- Use Chrome. In Safari's engine, the app lost the person in some runs.
- The angles still tremble a little from frame to frame.
EOF
```

The pull request should show 3 commits and 47 changed files. Merge it and publish the notes:

```bash
epic=epic/analyse-and-replay-video
version=v0.4.0

title=$(gh pr view $epic --json title --jq .title)
notes=$(gh pr view $epic --json body --jq .body)
gh pr checks $epic --watch &&
  gh pr merge $epic --merge --subject "$title" --body "$notes" &&
  gh release create $version --target release --title "$title" --notes "$notes" &&
  git fetch origin && git push origin origin/release:main
```

The last line is new. It moves `main` on GitHub up to `release`.

## Every epic from now on

Epic 5 is next, so it’s the example here. The [Week 3 guide](./week-3.md) has these commands in place for Epics 5, 6 and 7.

### Start the epic

```bash
git fetch origin
git switch -c epic/test-in-real-browsers origin/release
git push -u origin epic/test-in-real-browsers
```

### Build each feature

Give the feature a branch, and commit there as often as you like:

```bash
git switch -c feature/check-app-in-safari
```

When it works, open a pull request into the epic:

```bash
git push -u origin feature/check-app-in-safari
gh pr create --base epic/test-in-real-browsers --title "Feature 3: Check the app in Safari" --body ""
```

Then merge it:

```bash
gh pr checks --watch && gh pr merge --squash --delete-branch
```

This waits for GitHub’s checks and turns the feature into one commit on the epic’s branch. It also deletes the feature branch and puts your folder back on the epic, ready for the next feature.

### Finish the epic

When every feature is in and the done-when check passes, open the pull request into `release`. The title is the epic’s name and nothing else. The notes have one line for each feature:

```bash
gh pr create --base release --head epic/test-in-real-browsers --title "Epic 5: Test in real browsers" --body-file - <<'EOF'
- **Test the app with Playwright:** three browser tests use the whole app in Chrome, on a 3-second clip of a drawn figure.
- **Run the browser tests on GitHub:** they run after every push.
- **Check the app in Safari:** pictures now reach the model as plain pixels, so Safari's engine no longer loses the person.

## Known limits

- The angles still tremble a little from frame to frame.
EOF
```

Then merge it with the last block of Step 2. Start it with `epic=epic/test-in-real-browsers` and `version=v0.5.0`.

## See what each epic brought

On GitHub, the [Releases page](https://github.com/achman1729/movement-analyser/releases) lists every finished epic with its notes. Your repository is public, so anyone can read them there. In the terminal:

```bash
git fetch origin
gh release view v0.4.0
git log --first-parent origin/release
```

The second line shows one version. The third shows them all, newest first, because the notes are also in the merges themselves.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| `no checks reported` | GitHub hasn’t started them yet. Wait a few seconds and run it again. |
| A check fails | Nothing was merged. Fix it on the same branch, push, and run it again. |
| `gh pr create` fails with an error about a commit ID | GitHub’s SHA-256 support is still [a preview](https://blog.github.com/changelog/2026-12-03-sha-256-git-repositories-are-now-in-public-preview/). Open the pull request on the [compare page](https://github.com/achman1729/movement-analyser/compare/release...epic/setup-app-and-draw-skeleton) instead, and paste the title and notes. |
| You’d rather merge on the website | Use the arrow beside the green button. Choose **Squash and merge** for a feature. For an epic, choose **Create a merge commit** and paste the notes into the message, then run the block without its `gh pr merge` line. |
| You committed on `main` by mistake | Nothing is lost. `git switch -c feature/your-feature` takes the commit along, and `git branch -f main origin/main` puts `main` back. |
| `rejected` when `main` is moved up | Something was pushed straight to `main`. Bring it into the next epic with `git merge origin/main` on that epic’s branch. It then goes into `release` with the epic, and `main` moves up again. |
| The pull request in Step 2 has conflicts | Epics 1 and 2 were squashed. Repair it with the commands below. |

These tell git that Epics 1 and 2 are already in `release`. They change no files on that branch, but they switch your folder to it for a moment, so commit your work first:

```bash
git switch release
git pull
git merge -s ours -m "Record that Epics 1 and 2 are in release" epic/setup-app-and-draw-skeleton
git push
git switch -
```
