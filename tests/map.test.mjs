import test from 'node:test';import assert from 'node:assert/strict';import {SHAPES} from '../lib/kenya-map.mjs';import {COUNTIES} from '../lib/words.mjs';
test('the map has exactly the 47 counties',()=>assert.deepEqual(SHAPES.map(s=>s[0]).sort(),[...COUNTIES].sort()));
