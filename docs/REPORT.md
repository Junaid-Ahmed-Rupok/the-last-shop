# Release report

## Test results
| Suite | Result |
|---|---|
| Unit, property and replay (`npm test`) | 48 of 48 pass. The property test runs 200 seeds of random actions and checks the three accounting equations; the replay test saves and reloads after every action |
| Balance (`npm run test:balance`) | 18 of 18 pass, with 500 seeds for each strategy. See [BALANCE.md](BALANCE.md) |
| Browser (`npm run test:browser`) | 15 of 15 pass in Chromium: a full 30-day campaign, refresh in mid-day, watching against skipping, save files, damaged and blocked storage, keyboard-only play, dragging, all challenges, and layouts at 360, 768, 1280 and 1920 px |
| Automated accessibility audit (axe-core, run by hand) | No violations on 12 screens at 360 and 1280 px, in normal and high contrast |
| Served from a subpath | Every browser test runs under `/the-last-shop/`, with no console errors and no outside requests |

Measured: screens respond in 4 to 63 ms, 61 frames per second in headless Chromium, first load under 1.5 MB, a simulated day under 50 ms.

## Not met, or not checked
- **Firefox, Edge and Safari were not tested,** and neither were real phones. The phone results come from Chromium at phone sizes. The browser tests can run in the other engines with `BROWSER=firefox` or `BROWSER=webkit`; their downloads were blocked where this was built. The 30 frames per second target on a mid-range phone is therefore unconfirmed.
- **No person has played a whole campaign.** A script completed it. The first days were also played by script at desktop size (six days, mostly reading the text) and phone size (five days, looking at the top of each screen), and the problems found were fixed. The two-hour campaign and minutes-per-day targets are estimates. The open phase takes about 70 seconds at 1x.
- **Sound was not listened to.** It runs without errors, but levels and character need a human ear.
- **No screen reader was used.** Names, roles, focus order and contrast were checked automatically.
- **Balance:** two small differences from the reference table are explained in BALANCE.md. The simple reinvesting strategy survives every Hard run.
- **Art direction** is flat cut-paper shapes in SVG. There are no paper textures.
- **Weekly checkpoints** hold one campaign at a time; starting a new campaign replaces them.
