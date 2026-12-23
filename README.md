# The Last Shop

**[Play it in your browser](https://junaid-ahmed-rupok.github.io/the-last-shop/)**

A shop management game for the browser. You inherit a nearly bankrupt neighbourhood shop in Bellweather, a $1,200 loan and a bell that sticks. In thirty days you buy stock, arrange shelves, set prices, serve customers, deal with rivals and decide what kind of neighbour to be.

![The shop open for business](docs/screenshots/open.jpg)

| Closing report | Charts | On a phone |
|---|---|---|
| ![Closing report](docs/screenshots/closing.jpg) | ![Charts](docs/screenshots/books.jpg) | <img src="docs/screenshots/phone.jpg" width="200" alt="Arranging shelves on a phone"> |

- **Campaign:** 30 days, five endings, and earlier choices that come back later.
- **Endless Mode:** unlocked by reaching Day 30. Costs, rivals and expectations rise; you can run up to five shops.
- **Challenges:** six scenarios with bronze, silver and gold goals.
- 40 products, 8 suppliers, 36 events, 3 rivals, 30 achievements. No accounts, tracking, advertising or purchases.

## Run it

The game is plain HTML, CSS and JavaScript modules. There is nothing to install or build. Browsers do not load modules or JSON from `file://`, so opening `index.html` directly will not work. Start any local web server instead:

```
python3 -m http.server 8080
```

Then open <http://localhost:8080>.

## Test it

Node.js 22 or later is needed for testing only.

```
npm test                  # unit, property and replay tests, about 10 seconds
npm run test:balance      # 500 seeds for each strategy, about 3 minutes
npm install && npx playwright install chromium
npm run test:browser      # a full campaign, saves, keyboard play and layouts, about 2 minutes
```

`BROWSER=firefox npm run test:browser` or `BROWSER=webkit` runs the same tests in another engine, after `npx playwright install firefox webkit`.

`SEEDS=50 npm run test:balance` gives a quicker look. Browser screenshots go to `tests/browser/output/`.

## Controls

Everything works by tap, mouse or keyboard. Tab moves between controls and Enter or Space presses them. To stock a shelf, press a product and then a slot. With a mouse you can also drag products, in the list or in the picture of the shop. While the shop is open you can pause, change speed or skip to closing; skipping gives exactly the same result as watching.

The game saves itself after every step. The menu has five manual slots and save files you can download and open again.

## Add content

Content lives in `content/` as JSON. A new product, supplier, event, scenario or neighbourhood needs only a new entry. Mistakes are reported with the file, entry and field.

- **Money** is in cents: `"wholesaleCost": 160` is $1.60.
- **Product:** copy an entry in `products.json`, give it a new `id`, and add that `id` to the `products` list of at least one supplier in `suppliers.json`. `icon` is SVG drawn on a 32 × 32 grid. Optional `unlock` names an entry in `progression.json`; optional `season` names a festival in `locations.json`, or `any`.
- **Event:** `effects` start at once; each choice has its own. Effect kinds are `visitors`, `demand`, `cost`, `reliability`, `stock`, `cash`, `rep`, `clean`, `rel`, `service`, `tolerance`, `rival`, `opcost`, `morale`, `standing`, `flag`, `rent`, `loyalty` and `weather`. `conditions` use `[stat, operator, value]`, for example `["day", ">=", 5]`.
- **Scenario:** `setup` changes the start, `modifiers` are effects, and `goals` use the same conditions.
- **Numbers** for the economy are in `economy.json` and `difficulty.json`. Run the balance tests after changing them.

## How the code is organised

| Folder | Purpose |
|---|---|
| `src/engine/` | The simulation. No page, storage, clock or `Math.random()`. State changes only through `dispatch(state, action)` |
| `src/ui/` | Drawing and input |
| `src/platform/` | Storage, save files, sound, content loading |
| `docs/` | [Balance results](docs/BALANCE.md), [design decisions](docs/DECISIONS.md) and the [release report](docs/REPORT.md) |

## Publish on GitHub Pages

1. Push this folder to a GitHub repository.
2. In the repository, open **Settings**, then **Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
4. After a minute the game is at `https://<your-name>.github.io/<repository>/`.

All paths are relative, so it works from a repository subpath. The empty `.nojekyll` file tells GitHub Pages to serve the files as they are; keep it.

## Licence

Code: [MIT](LICENSE). Artwork, story and names: all rights reserved, see [LICENSE-ASSETS](LICENSE-ASSETS).
