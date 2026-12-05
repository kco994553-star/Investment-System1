'use strict';
const assert = require('node:assert/strict');
const g = require('./pattern-geometry.js');
const vectors = require('./pattern-geometry-vectors.json');
for (const [operation,args,expected] of vectors) assert.deepEqual(g[operation](...args),expected);
console.log(vectors.length + ' synthetic geometry vectors passed');
const args = vectors.at(-1)[1];
assert.throws(() => g.live_objects(args[0], args[1], 'pattern-rules/1', args[3]), /RULE_MISMATCH/);
