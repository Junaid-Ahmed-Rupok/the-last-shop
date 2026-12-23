# Design decisions

Choices made where the specification was open, with the reason.

## Economy
- **Loan interest is paid in cash each night**, not added to the debt. Four $300 instalments then clear $1,200 exactly, and the balance table's cash figures reconcile.
- **Late instalments.** Forced instalments always clear the loan by Day 28, so "survived with debt" could never happen. Up to twice, the player can ask the bank to skip tonight's instalment for a $15 fee. This keeps cash in the shop and puts the better endings at risk.
- **Insolvency day.** A run ends at the third closing in a row below zero, so its last day is two days after cash first goes negative.
- **New products enter customers' lists when you first order them.** Shopping lists are drawn from "all unlocked products", so unlocking a category would otherwise hurt a player who did not want it. Now unlocking is permission, and stocking is the commitment: people keep asking afterwards.
- **"Too expensive"** covers every shopper who found the item and declined. At the usual price about a third still do, and the report says so.
- **Grants and fees** appear as a negative event cost, because the profit definition has no "other income" line.
- **Extra content files.** `economy.json` holds formula values and `progression.json` holds unlocks, ranks and achievements, so no balance number sits in code.
- **Storage space is unlimited.** Cash and spoilage already limit overbuying.
- **Hard has 4% dearer wholesale prices and more frequent trouble** than the specification's table lists. Without them it barely differed from Normal.

## The shop
- **Eye level** adds 0.02 presentation, each stocked **window slot** adds 0.4% visitors, and **checkout slots** trigger impulse purchases of items up to $7.
- **Speed against care** in the open phase: three paces, and six moments of personal attention a day. Attention can go on customers or on sweeping.
- **Unanswered questions** take the cautious choice, both when skipping and when opening with a morning question unanswered. The buyout offer is never accepted by default, and accepting it asks twice.
- **The bank, the storm and the post** share one entry in the cast, for beats with no speaker.

## Events and rivals
- The 25% cap on event costs applies on every difficulty, and to story choices.
- No random major trouble starts within three days of the story's own storm on Day 17.
- Rivals' visitors and profit are estimated from their attractiveness, not simulated customer by customer.
- Rivals keep to the 0.80–1.25 competition range through a power of 0.3, which stops early success from compounding.

## Modes
- The campaign must be finished, not won, to unlock Endless Mode.
- A branch without a supervisor stays open when you are elsewhere, with worse service and no restocking.
- Challenges start without the loan or opening bills, so each tests one skill.

## Interface
- On touch screens stock moves by tapping. Dragging there would fight with scrolling.
- Shelves in the picture are also drop targets, but the list beside it is the complete, accessible control.
- There are no single-key shortcuts, because they interfere with screen readers and speech input.
- The ledger merges finished days after three days, and drops product detail after 45, to keep long saves small. Totals by day never change, and a test checks this.
