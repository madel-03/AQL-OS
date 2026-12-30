import test from 'node:test';
import assert from 'node:assert/strict';
import {researchStore} from '../stores/research-store.js';

test('recovery claims interrupted jobs once and skips racing heartbeats or completions', async () => {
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
          select(){return this},
          maybeSingle(){
            const row=rows.find(row=>checks.every(check=>check(row)));
            if (row) row.metadata=metadata;
            return {data:row};
          }
        };
      }
    };
  }};
  const claimed=[];
  await researchStore(db,'new').recover(async (user,id,claim)=>{
    const job=await claim();
    if(job) claimed.push(job.id);
    assert.equal(await claim(),null);
  });
  assert.deepEqual(claimed,['expired','legacy']);
  assert.equal(rows[0].metadata.worker,'new');
  assert.equal(rows[0].metadata.resume_count,1);
  assert.equal(rows[1].metadata.worker,'old');
  assert.equal(rows[2].metadata.status,'completed');
});
