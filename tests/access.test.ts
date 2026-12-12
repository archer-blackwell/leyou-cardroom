import test from 'node:test';
import assert from 'node:assert/strict';
import {checkAccess} from '../server/access.ts';
test('mock identities enforce Beijing playing hours at boundaries and block child purchases',()=>{
  const friday=new Date('2026-12-04T12:00:00.000Z');
  assert.doesNotThrow(()=>checkAccess('teen','match',friday,[]));
  assert.throws(()=>checkAccess('child','gift',friday,[]));
  assert.throws(()=>checkAccess('unverified','practice',friday,[]));
  assert.throws(()=>checkAccess('teen','move',new Date('2026-12-04T13:00:00Z'),[]));
  assert.doesNotThrow(()=>checkAccess('teen','regional',new Date('2026-12-02T12:00:00Z'),['2026-12-02']));
  assert.doesNotThrow(()=>checkAccess('teen','leave',new Date('2026-12-04T13:00:00Z'),[]));
});
