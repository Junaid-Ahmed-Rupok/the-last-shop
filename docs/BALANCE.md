# Balance results

Measured with `npm run test:balance`. Normal difficulty, 30 days. The core economy leaves events, rivals, employees, weather, price drift, unlocks and relationship discounts off.

## Core economy: 500 seeds for each strategy

| Strategy | Target | Result |
|---|---|---|
| Never restocks | 100% insolvent, around Day 13 | 100%, Day 14.0 |
| Prices 50% above reference | 100%, around Day 13 | 100%, Day 13.7 |
| Prices 25% below reference | 100%, around Day 27 | 99.6%, Day 27.4 |
| Clears the loan on Day 1 | 100%, around Day 4 | 100%, Day 5.1 |
| Steady, at reference | cash $1,270, net $1,380, reputation 68 | $1,398, $1,446, 64.6 |
| Reinvests, at reference | cash $1,380, net $2,740, reputation 78 | $1,372, $2,677, 73.6 |
| Reinvests, 10% below | cash $1,210, net $2,510, reputation 84 | $1,056, $2,310, 82.1 |

Net profit is before depreciation. Every average is within 15% of its target.

**Two differences to know about**
- *25% below reference:* 2 of 500 runs scrape through with a few dollars. The test allows up to 2%.
- *Clears the loan on Day 1:* the run closes at the third closing below zero, on Day 5.1 on average. The day differs from the target by about one day, more than 15% of so small a number.

## Starting values that were changed or chosen

| Value | Setting | Reason |
|---|---|---|
| Eye level | 0.02 presentation | At 0.03 the steady strategy ended 20% above its cash target |
| Window slot | 0.4% visitors each | Same |
| Impulse chance | 22%, others 2% | Same |
| Product ranking in the strategies | Demand × margin at reference prices | Ranking at the discounted price left 70% of the 25%-below runs solvent |
| Relationship discount | Full game only | It alone kept the 25%-below strategy alive |

## Full game: events, rivals, employees and story on

| Check | Target | Result |
|---|---|---|
| Reinvesting strategy survives, Normal | at least 90% | 100% of 100 runs |
| Reinvesting strategy survives, Hard | at least 70% | 100% of 100 runs |
| Best play style over 60 seeds | no style always best | cheap wholesaler 22, bulk 22, low prices 12, reference 2, local 2 |
| Top-earning product over 30 seeds | no product always best | coffee 23, tissue 6, batteries 1 |

### Hard

Survival on Hard was 100% for almost every style with only the specified settings, so three things were added: wholesale prices 4% higher, twice the weight on negative events (was 1.45), and shorter warnings. 40 seeds each:

| Player | Survives | Finishes first |
|---|---|---|
| Prices 8% high | 80% | 0% |
| Buys in bulk, takes the cautious choice every time | 97.5% | 0% |
| Mixes suppliers, takes the active choice in story and events | 95% | 45% |

The specification's simple reinvesting strategy still survives every Hard run, because it never overspends. Hard mainly tests whether you can finish first.

## Challenges: 7 play styles, 12 seeds each

| Challenge | Gold | Silver | Bronze | Lost | Doing nothing |
|---|---|---|---|---|---|
| Shoestring | 10 | 62 | 11 | 1 | Lost |
| No Shelf Space | 16 | 55 | 13 | 0 | Lost |
| Price War | 20 | 50 | 14 | 0 | Lost |
| Perishables Only | 2 | 21 | 43 | 18 | Lost |
| Bad Reputation | 10 | 62 | 12 | 0 | Lost |
| Festival Rush | 2 | 82 | 0 | 0 | Lost |
