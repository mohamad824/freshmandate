// Local proof of the video story on the blocker-closed baseline seed:
// same mandate, same request -> ALLOW, then the SOP moves -> HOLD.
// (On the live site KAN-6 is still open, so the real mandate is HOLD
// until that blocker is closed; see README "Demo site data".)
import { evaluateMandate, explainHold, verifyChain } from './core/engine.js';
import { seedMandate, seedRequest, seedContext, driftedContext } from './core/seed.js';

const mandate = seedMandate();
const request = seedRequest();

console.log(`FreshMandate demo — mandate ${mandate.id}, request ${request.id} (${request.amount} ${mandate.currency} to ${request.recipientId})\n`);

const before = evaluateMandate({ mandate, request, context: seedContext() });
console.log(`1) SOP at approved v1  -> ${before.verdict}`);
console.log(`   receipt ${before.receipt.hash.slice(0, 16)}…  rules passed ${before.rules.filter((r) => r.pass).length}/${before.rules.length}\n`);

const after = evaluateMandate({ mandate, request, context: driftedContext(), previousReceipt: before.receipt });
console.log(`2) SOP edited to v2    -> ${after.verdict}`);
console.log(explainHold(after).split('\n').map((l) => `   ${l}`).join('\n'));
console.log(`   receipt ${after.receipt.hash.slice(0, 16)}…  chained to previous: ${after.receipt.previousReceiptHash === before.receipt.hash}\n`);

const chain = verifyChain([before.receipt, after.receipt]);
console.log(`Receipt chain verification: ${chain.ok ? `OK (${chain.length} receipts)` : `BROKEN at ${chain.brokenAt}: ${chain.reason}`}`);
