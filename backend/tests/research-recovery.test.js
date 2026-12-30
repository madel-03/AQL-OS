import test from 'node:test';
import assert from 'node:assert/strict';
import {researchStore} from '../stores/research-store.js';

test('recovery persists interrupted jobs and skips racing heartbeats or completions', async () => {
  const base = {user_id:'owner',metadata:{status:'writing',worker:'old',revision:'v1',lease_until:1}};
  const rows = ['expired','renewed','finished','legacy'].map(id=>({...structuredClone(base),id}));
  rows[3].metadata = {status:'running'};
  const db = {from(table){
    assert.equal(table,'research_jobs');
    return {
      select(){return this},in(){return this},or(){return this},order(){return this},
      limit(){
        const data = structuredClone(rows);
        rows[1].metadata.lease_until = Date.now()+120000;
        rows[2].metadata.status = 'completed';
        return {data};
      },
      update({metadata}){
        const checks = [];
        return {
          eq(key,v){checks.push(row=>(key.startsWith('metadata->>') ? row.metadata[key.slice(11)] : row[key])===v);return this},
          is(key){return this.eq(key,undefined)},
          then(done){for(const row of rows) if(checks.every(check=>check(row))) row.metadata=metadata;done({})}
        };
      }
    };
  }};
  await researchStore(db).recover(stage=>({failure_stage:stage,error_code:'SERVER_RESTARTED'}));
  assert.deepEqual(rows.map(row=>row.metadata.status),['failed','writing','completed','failed']);
  assert.equal(rows[0].metadata.failure_stage,'writing');
  assert.equal(rows[3].metadata.failure_stage,'running');
});
