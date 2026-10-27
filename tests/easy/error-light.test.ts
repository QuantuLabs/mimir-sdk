// MimirError.from before price.ts loads: Mimir's custom error number from the logs, with its retry; a foreign program stays UNKNOWN.
import assert from 'node:assert/strict';
import { MimirError } from '../../src/root.js';

const failed = (program: string, hex: string) => Object.assign(new Error('Simulation failed'), { logs: [`Program ${program} failed: custom program error: 0x${hex}`] });
const e = MimirError.from(failed('hBYrGHXVCQsnduDERkVnViCXNYawpHCvN5y3GsMiMiR', '1f'));
assert.deepEqual([e.code, e.retry, e.name], [31, 'later', 'Custom31']);
assert.equal(MimirError.from(failed('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', '1f')).code, 'UNKNOWN');
console.log('MimirError light classifier: ok');
