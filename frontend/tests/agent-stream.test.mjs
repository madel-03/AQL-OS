import test from 'node:test';
import assert from 'node:assert/strict';
import { readRun, updateRun } from '../src/features/agent/agent-stream.js';

test('Arabic and multiple events survive arbitrary network chunk boundaries', async () => {
  const data = [
    {type:'plan',steps:[{tool:'list_tasks'},{tool:'create_task'}]},
    {type:'read',index:0,count:2,links:[]},
    {type:'summary',text:'مراجعة الأسبوع'},
    {type:'review',next:{id:'pending',steps:[{tool:'create_task',args:{title:'تقرير'}}]}},
  ];
  const bytes = new TextEncoder().encode(data.map(x=>JSON.stringify(x)).join('\n'));
  const stream = new ReadableStream({start(c){
    for(let i=0;i<bytes.length;i++)c.enqueue(bytes.slice(i,i+1));
    c.close();
  }});
  let state={steps:[],completed:[]};
  await readRun(new Response(stream),event=>{state=updateRun(state,event);});
  assert.equal(state.completed.length,1);
  assert.equal(state.summary,'مراجعة الأسبوع');
  assert.equal(state.phase,'review');
  assert.equal(state.steps[1].args.title,'تقرير');
});

test('an interrupted plan or a quota error never becomes a success receipt',async()=>{
  await assert.rejects(readRun(new Response('{"type":"planning"}\n'),()=>{}),/interrupted/);
  await assert.rejects(readRun(new Response('',{status:429}),()=>{}),/limit/);
});
