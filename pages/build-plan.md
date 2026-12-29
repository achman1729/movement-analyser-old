# Build plan


## Summary

Version 1 is a personal web app that turns a side-view video of a squat set into a skeleton overlay, joint angles, a rep count and form feedback. At 20 hours a week it takes about 6 weeks, plus a buffer week.

- **Lift:** squat only, filmed side-on.
- **User:** just you, so no accounts, backend or app store.
- **Platform:** React + TypeScript web app, installable on your phone’s home screen.
- **Mode:** recorded sets only; live feedback comes after v1.
- **Processing:** on the device with [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker), so videos never leave your device.
- **Growth:** each exercise and camera view is a profile, so new lifts and views plug in without engine changes. RTMPose is the backup pose model.

v1 is done when you can film a set at the gym, upload it from your phone and read an accurate report in under 2 minutes.

## Architecture

The whole app is a static website: your phone’s browser does all the work, so there is no server to build, run or pay for.

![Everything runs in the browser; no server touches your videos](./drawings/architecture.svg)

Frames travel along the top row and results come back along the middle row. Tuning a check or adding an exercise only touches its profile.

| Layer | Choice | Why |
| --- | --- | --- |
| App | Vite + React + TypeScript | Your existing stack, with a fast dev server |
| Look | Material UI | Ready-made buttons, fields and tables, so there’s no CSS file to write |
| Pose model | [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker): lite, full and heavy | Runs in the browser; VIDEO mode never skips a frame |
| Backup pose model | [RTMPose](https://ar5iv.labs.arxiv.org/html/2303.07399), 26-point Halpe version, via ONNX Runtime Web | Includes feet; finds people without needing a face, so it suits back views |
| Background work | Web Worker | Keeps the page responsive while frames process |
| Charts | MUI X Charts | Smooth time-series charts for the angles |
| Storage | IndexedDB via Dexie | History stays on the device, with no backend |
| Tests | Vitest, Playwright and GitHub Actions | At every push, engine tests run on saved landmarks and browser tests run the whole app |
| Hosting | Vercel or Netlify, as an installable PWA | Free HTTPS hosting; works offline once cached |

## How the analysis works

Every video goes through eight steps, all inside the browser.

1. **Load** the video from your camera roll and read its size, length and frame rate.
2. **Step through frames** at a fixed rate (30 or 60 per second), giving each frame a rising timestamp.
3. **Find the body:** [Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker) in VIDEO mode returns 33 landmarks per frame, each with a visibility score, and never skips a frame. Its body mask also gives the edge of your back, from shoulder to hip height: the back line.
4. **Clean the data:** convert landmarks to pixels, keep the side facing the camera, fill short gaps and smooth each track.
5. **Compute angles** for every frame: knee, hip, thigh against horizontal, torso lean and shin.
6. **Split into reps** using hip height scaled to the set’s full range, with two thresholds so jitter can’t create false reps.
7. **Measure each rep:** bottom angles, descent, pause and ascent times, torso lean and bar drift over mid-foot.
8. **Check form and report:** run the squat checks, then show the skeleton over the video, an angle chart, a rep table and clickable flags.

Each joint angle comes from three landmarks A, B and C, where B is the joint itself (knee = hip, knee, ankle):

```text
θ = arccos( BA · BC / (|BA| × |BC|) )
```

Landmarks arrive scaled 0–1 separately for width and height, so multiply x by the video width and y by its height before computing any angle. Skipping this skews every angle on a non-square video.

Smoothing runs forwards and then backwards over the whole set, which removes jitter without the lag a live filter adds. Start with a 6 Hz low-pass filter and tune it on your clips.

Steps 4 to 8 read named joints (hip, knee, heel) from a small mapping layer, never a model’s point numbers. The exercise profile supplies their rep signal, angles and checks. Swapping the pose model or adding an exercise then touches one file.

A 2026 validation study of BlazePose, the model inside Pose Landmarker, found its knee-angle error varies with the angle and with frame quality. On squats, the error (RMSE) fell from 25.43° to 8.78° once low-confidence frames were dropped ([study](https://preprints.jmir.org/preprint/102399)). So the engine skips low-confidence frames, and Epic 7 measures the remaining offset per angle range on your clips and subtracts it.

## Schedule

Ten epics fill six build weeks. At 20 hours each that makes 120 hours, plus a buffer week for anything that slips.

| Week | Epic | Finished when |
| --- | --- | --- |
| 1 | [Epic 1: Setup app](#epic-1-setup-app)<br>Scaffold the repo, pose models, Snyk and SonarQube, Harness | The app starts, and the checks from GitHub, Snyk, SonarQube and Harness pass |
| 1 | [Epic 2: Draw skeleton on a canvas over the video](#epic-2-draw-skeleton-on-a-canvas-over-the-video)<br>Joints on the paused frame, skeleton, phone check | The skeleton tracks your own clip on laptop and phone |
| 2 | [Epic 3: Analyse the whole video](#epic-3-analyse-the-whole-video)<br>Every frame, Web Worker, model switch, timings | A 30-second set processes with no skipped frames |
| 2 | [Epic 4: Replay and save the set](#epic-4-replay-and-save-the-set)<br>Saved joints, synced replay, back line | The skeleton follows the whole replay, and the joints are saved |
| 3 | [Epic 5: Test in real browsers](#epic-5-test-in-real-browsers)<br>Playwright, GitHub, Safari | Browser tests pass on GitHub, and Safari matches Chrome |
| 3 | [Epic 6: Measure the joint angles](#epic-6-measure-the-joint-angles)<br>Clean joints, five angles, angle chart | The knee line dips once per rep, in step with the video |
| 3 | [Epic 7: Check the knee angle by hand](#epic-7-check-the-knee-angle-by-hand)<br>First 10 sets, your labels, offset fix | The knee angle is within 5° of hand measurement, offset removed |
| 4 | [Epic 8: Count and measure reps](#epic-8-count-and-measure-reps)<br>Rep detection, per-rep metrics, evaluation script | Reps are right on 95% of sets, depth on 90% of reps |
| 5 | [Epic 9: Check squat form](#epic-9-check-squat-form)<br>Squat profile, six checks, flags, warnings | Fault clips get flagged, clean reps stay quiet |
| 6 | [Epic 10: Take it to the gym](#epic-10-take-it-to-the-gym)<br>Guide screen, history, PWA, two real sessions | Film to report in under 2 minutes at the gym |
| 7 | Buffer<br>Catch-up only; nothing new gets added | v1 is done: every target is met |

Every week has 20 hours, and week 7 is buffer.

Start an epic only once the previous one has passed its check; if one fails, spend buffer time on it instead of carrying the gap forward. The [last section](#epics-and-features) breaks each epic into features.

## Squat form checks

Six checks make up v1, with a seventh, back rounding, on trial. Every threshold below is a starting guess, tuned against your labelled clips in Epic 9.

| Check | What it measures | Flag when (starting threshold) |
| --- | --- | --- |
| Depth | Thigh angle (hip–knee line against horizontal) at the bottom | Hip stays above knee height (thigh angle above 0°) |
| Depth consistency | Bottom thigh angle across the set | Spread between reps is over 8° |
| Hips rising first | Torso lean during the first third of the ascent | Lean grows by more than 10° |
| Bar drift | Shoulder position (the bar’s stand-in) over mid-foot, against where the rep started | Moves more than 35% of foot length forwards or back |
| Heels lifting | Heel height against standing | Rises more than 10% of foot length |
| Slowing reps | Ascent time against rep 1 | Takes 40% longer than rep 1 |
| Back rounding (trial) | Bend of your lower back at the bottom, from the lower half of the back line | Rounds 10° more than in your flat-back set |

Each check is a small pure function with its threshold in one config file, so tuning never touches the engine. Competition depth (hip crease below the top of the knee) sits slightly below this thigh line, so set your own target from reps you have judged.

Back rounding is on trial, because the pose model has no spine points. The check reads the lower half of the back line instead, the part that plates on the bar don’t hide. A loose shirt can still mislead it.

It compares each rep with a set where you keep your back flat, not with standing, because some rounding is normal. In a [2024 study](https://pmc.ncbi.nlm.nih.gov/articles/PMC11368446) of 18 experienced lifters, the lower back rounded by 18° on average between the start and the bottom. On your first clip the line bent by about 15°, give or take 3° between reps, so a 10° margin should clear the noise.

The trial needs three short sets without weight, filmed side-on in a fitted top:

1. **Flat back:** this set becomes the baseline.
2. **Flat back again:** the check must flag none of these reps.
3. **Rounding on purpose:** the check must flag at least 9 in 10.

If it fails, or Epic 9 runs short, v1 ships with the six checks. The next thing to try would be [SpinePose](https://arxiv.org/html/2504.08110v1), a second model with nine points along the spine.

Knees caving in is out of reach for v1, because it needs a front view.

## Camera views and exercise profiles

Each exercise-and-view pair is a profile, so new lifts and camera angles plug in without changing the engine. v1 ships one profile: squat from the side.

A profile sets:

1. The joints it needs, by name (hip, knee, heel), not by a model’s point numbers.
2. Its angles and measurements.
3. Its rep signal: hip height for squats and hack squats, wrist height for presses and deadlifts, nose height against the hands for pull-ups, elbow angle for rows and curls.
4. Its checks and thresholds.
5. Its accuracy check: the lift’s main angle measured by hand on 10 clips, with its own offset, as Epic 7 does for the knee.
6. Its setup guide and camera check: overlapping shoulders mean side-on, shoulders far apart mean front or back, and a visible face tells front from back.

| Exercise | Side view | Front view | Back view |
| --- | --- | --- | --- |
| Squat | Depth, torso lean, bar over mid-foot, heels, back rounding (trial) | Knees caving in, stance width, hip shift | Hip shift, left–right balance |
| Hack squat (machine) | Depth from the knee angle, hips lifting off the pad, heels | Knees caving in, stance width | Not useful |
| Deadlift | Start position, hips rising first, bar over mid-foot, lockout | Bar tilt, uneven lockout | Left–right balance |
| Bench press | Bar path, touch point, elbow angle | From the feet: bar tilt, uneven lockout, elbow flare | Not useful |
| Overhead press | Bar path around the face, leaning back, lockout | Bar tilt, uneven lockout, shrug at the top | Same as front |
| Pull-up | Swinging, full hang at the bottom | Chin above hands, shoulders pulled down before the elbows bend | Left–right balance, elbow path |
| Row | Torso angle, elbow travel | Limited | Left–right balance, shoulder blades squeezing together |
| Curl | Elbow angle at the top and bottom, upper arm staying still, body swing | Left–right balance, elbows drifting out | Not useful |

One camera sees movement across the picture well and movement towards it poorly. That is why the side view carries most lifts, while front and back views add left–right checks.

A good knee angle doesn’t mean a good elbow angle, so each new lift gets its own accuracy check. On a picture of a curl that shows 139° at the elbow, the Full model read 156° and Heavy read 147°. No checks go live for a lift until its main angle is within 5° of the hand measurements.

Mainstream pose models don’t track the shoulder blades ([source](https://www.biorxiv.org/content/10.64898/2025.12.04.692368.full.pdf)), so pull-up, press and row profiles estimate them from the shoulder points. Shoulder-to-ear distance, scaled by torso length, shows shrugging up or pulling down; the gap between the shoulders shows the blades squeezing together. Treat both as cues: they miss rotation and winging, and loose clothing blurs them.

Back views are MediaPipe’s weak spot, because its person detector relies on the face ([BlazePose paper](https://arxiv.org/pdf/2006.10204)). Test back-view clips as soon as those profiles start, and move them to RTMPose if MediaPipe loses track of you.

## Recording guide

Film every test set and every real set the same way, because angles are only accurate from a true side view.

- Phone on a tripod at hip height, about 3 m away, looking straight at your side.
- Phone in portrait. Switch to landscape only if the walkout from the rack goes out of frame.
- Phone level, using the camera’s grid or level. If it leans, the thigh and torso angles are off by the same amount.
- 1× lens, not 0.5×, which bends the edges of the picture.
- Whole body, bar and feet in frame for the entire set, from unrack to re-rack.
- 60 fps if your phone offers it; 30 fps at minimum.
- Light from the front or above, not a bright window behind you.
- Fitted clothing, so hips and knees are clearly visible and the back line follows your back, not your shirt.
- Nothing between camera and lifter: rack uprights and plates on the floor can hide joints.

## Testing and accuracy targets

v1 ships when it meets the five targets below on a library of 30 of your own clips.

- 20 normal sets at different loads and rep counts.
- 5 sets with deliberate faults: shallow reps, heels lifting, hips rising first, bar drifting forwards.
- 5 sets in bad conditions: angled camera, baggy clothes, dim light, body partly out of frame.

For each clip, note the rep count and your own depth call per rep, made by pausing at the bottom. On 10 clean clips, also measure the knee by hand in the app: at the bottom, halfway up and standing. Keep one labels file per clip, and fit the knee-angle offset on half of the hand-measured clips.

| Metric | Target |
| --- | --- |
| Rep count | Exact on at least 95% of sets |
| Depth call | Matches yours on at least 90% of reps |
| Bottom knee angle | Within 5° after offset correction, on clips not used to fit it (loosen to 7° if needed) |
| Processing time | Under 60 s for a 30-second set on your phone, full model |
| Bad-condition clips | A quality warning on every one, never silent wrong numbers |

Save each clip’s landmarks as JSON once, so engine tests run in milliseconds without the model. Vitest covers the angle maths, smoothing, rep detection and each check. Playwright, in a folder of its own, tests the whole app in Chrome on a 3-second clip. An evaluation script scores the engine against your labels, and GitHub Actions runs all three on every push.

## Risks and mitigations

The biggest risk is wrong angles from a bad camera position, so the app checks the setup before trusting any number.

| Risk | Effect | Mitigation |
| --- | --- | --- |
| Camera not side-on | Distorted angles and wrong depth calls | Recording guide, plus a warning when left and right hips sit far apart horizontally |
| Joints hidden by plates or uprights | Gaps at the bottom of reps, where it matters most | Visibility threshold, short gaps filled, a warning on long ones |
| Slow processing on your phone | Long waits after each set | Model switch, every second frame for rep counting, faster decoding (WebCodecs) later |
| Mobile browser quirks, especially iOS Safari | Works on the laptop, fails on the phone | Test on your phone from Epic 2 |
| Hip landmark is not the hip crease | Depth calls slightly off the competition standard | Calibrate the depth threshold against your own judged reps |
| MediaPipe misses the knee-angle target, even after offset correction | Angles can’t be trusted | Swap in RTMPose (26-point Halpe version); named joints keep the change to one file |
| New ideas (more lifts, live mode) | v1 never finishes | Park them in After v1 until every target is met |
| Busy weeks cut the 20 hours | The schedule slips | Buffer week, and a done-when check closing each epic |

## After v1

These ideas wait until v1 meets every target, roughly in this order.

1. **Front-view squat profile** for knees caving in and left–right balance.
2. **Hack squat profile (side):** reuses the squat’s joints and rep signal. Depth comes from the knee angle, because you lean back on the machine. Keep the heel, consistency and slowing-rep checks, drop the torso, bar and back-rounding ones, and add one for hips lifting off the pad. Film one set first, to see whether the frame or plates hide your hip or knee.
3. **Bar tracking:** tap a plate in the first frame and follow it with an OpenCV.js tracker for the true bar path. A full-size plate is 45 cm across, which gives the scale for bar speed.
4. **History:** compare sets and track depth and speed over the weeks.
5. **More profiles:** deadlift and curls (side), overhead press (side and front), pull-ups (front and back) and rows (side and back); bench press last, as it is the hardest to track. Each one starts with its own accuracy check.
6. **Back views:** test MediaPipe early, and move back-view profiles to RTMPose if it loses track of you.
7. **Live mode:** a light model gives audio cues while you film, then the full analysis runs once you rack the bar.
8. **Native app:** wrap the web app or move to React Native, only if the browser becomes the bottleneck.
9. **Public release for other lifters:** parked until v1 is done. When it starts:
   - Pick out the lifter when other people walk through the shot.
   - Test with 10–20 lifters of different builds and clothing, on cheap and current phones.
   - Add a live framing check and default thresholds with presets.
   - Keep data on the device, with export and import.
   - Check TGA wellness rules, privacy law and model licences.
   - Run a beta with lifters from your gym.

## Epics and features

Each epic is a milestone made up of features. Tick a feature off when it works. An epic is finished when it passes its done-when check in the schedule.

### Epic 1: Setup app

- [ ] **Feature 1: Scaffold the repo**

  Vite, React, TypeScript, ESLint, Prettier and Vitest, with GitHub Actions running tests.
- [ ] **Feature 2: Download the pose models**

  The lite, full and heavy models go into `/public/models`.
- [ ] **Feature 3: Add Snyk and SonarQube**

  Snyk looks for known security problems in the packages and in your own code, on every pull request. SonarQube Cloud checks code quality and test coverage on pull requests into `release`, which is all its free plan covers. Both need your accounts and the secrets `SNYK_TOKEN` and `SONAR_TOKEN`.
- [ ] **Feature 4: Configure Harness**

  Connect the repository to Harness, and let a pipeline run the project’s checks on every pull request. Test first that Harness can read this repository, because it uses git’s newer SHA-256 format.

### Epic 2: Draw skeleton on a canvas over the video

- [ ] **Feature 1: Run Pose Landmarker on the paused frame**

  Load a clip, pause it and find the joints in that frame.
- [ ] **Feature 2: Draw the skeleton on a canvas over the video**

  The joints and the lines between them lie on top of the picture.
- [ ] **Feature 3: Check it on your phone**

  Open the dev build on your phone and check the same clip works there.

### Epic 3: Analyse the whole video

- [ ] **Feature 1: Read every frame**

  Step through the video at 30 or 60 fps with rising timestamps, a progress bar and a cancel button.
- [ ] **Feature 2: Move detection into a Web Worker**

  The page stays responsive while the model works.
- [ ] **Feature 3: Add a model switch and a timing panel**

  Switch between lite, full and heavy. The panel shows ms per frame and the total time.
- [ ] **Feature 4: Compare the model speeds**

  Note ms per frame for each model on your phone and laptop.

### Epic 4: Replay and save the set

- [ ] **Feature 1: Save the joints**

  Store the landmarks of every frame, tagged with the camera view, and export them as JSON test fixtures.
- [ ] **Feature 2: Replay with the skeleton**

  Play the video with the stored skeleton synced to it.
- [ ] **Feature 3: Trace the back line**

  Find the edge of your back and save it with the joints.

### Epic 5: Test in real browsers

- [ ] **Feature 1: Test the app with Playwright**

  Run the whole app in Chrome on a 3-second clip.
- [ ] **Feature 2: Run the browser tests on GitHub**

  Make them pass on every push. They use a drawn test clip, so the repository can stay public.
- [ ] **Feature 3: Check the app in Safari**

  Fix how pictures reach the model, then try the app in Safari itself.

### Epic 6: Measure the joint angles

- [ ] **Feature 1: Clean the joints**

  Build the engine as a pure TypeScript module: named-joint mapping, pixel conversion, side choice, gap filling and smoothing.
- [ ] **Feature 2: Compute the angles**

  Knee, hip, thigh, torso and shin, for every frame.
- [ ] **Feature 3: Chart the angles**

  Show them over time, with a cursor synced to the video.
- [ ] **Feature 4: Save the exercise**

  Store it with each recording, and treat files without one as squats.

### Epic 7: Check the knee angle by hand

- [ ] **Feature 1: Film your first 10 sets**

  Side-view squat sets, filmed with the recording guide.
- [ ] **Feature 2: Label the clips**

  Note rep counts and depth calls for those 10 clips in the app.
- [ ] **Feature 3: Correct the knee angle**

  Measure knee angles by hand on those clips, then correct the app’s angle with them.

### Epic 8: Count and measure reps

- [ ] **Feature 1: Detect reps**

  Use two thresholds on the profile’s rep signal (hip height for squats), and ignore the walkout and re-rack.
- [ ] **Feature 2: Measure each rep**

  Bottom angles, descent, pause and ascent times, torso lean and bar drift.
- [ ] **Feature 3: Show a rep table**

  Add rep markers on the video scrubber too.
- [ ] **Feature 4: Score the app**

  Write the evaluation script that scores the engine against your labels.
- [ ] **Feature 5: Film the rest of the library**

  Film and label 10 normal sets, 5 deliberate-fault sets and 5 bad-condition sets.

### Epic 9: Check squat form

- [ ] **Feature 1: Write the squat profile**

  For the side view: joints, rep signal, the six checks and their thresholds.
- [ ] **Feature 2: Show flags and a summary**

  Each flag jumps the video to the right moment, and a card sums up the set.
- [ ] **Feature 3: Warn about bad clips**

  Add camera-angle and visibility warnings.
- [ ] **Feature 4: Tune the thresholds**

  Stop when fault clips get flagged and clean reps stay quiet.
- [ ] **Feature 5: Film the back-rounding sets**

  Three sets without weight: two with a flat back and one rounding on purpose.
- [ ] **Feature 6: Try the back-rounding check**

  Run the trial, and switch the check on only if it passes.

### Epic 10: Take it to the gym

- [ ] **Feature 1: Add a recording guide screen**

  It shows how to film before you upload.
- [ ] **Feature 2: Save past analyses**

  Keep them in IndexedDB and list them.
- [ ] **Feature 3: Make it installable**

  Turn it into a PWA, with the models cached for offline use.
- [ ] **Feature 4: Use it at the gym**

  Take it to two real sessions and fix whatever slows you down.
- [ ] **Feature 5: Confirm every target**

  Re-run the evaluation and check each target in this plan.

### Buffer week

- [ ] Catch up on anything that slipped; add nothing new
