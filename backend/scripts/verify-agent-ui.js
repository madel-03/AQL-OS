import puppeteer from 'puppeteer';
import express from 'express';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import dotenv from 'dotenv';
import { createAgentRouter } from '../routes/agent.js';

const origin = 'http://127.0.0.1:5176';
const env = dotenv.parse(await readFile('../frontend/.env', 'utf8'));
const project = new URL(env.VITE_SUPABASE_URL).hostname.split('.')[0];
const id = randomUUID();
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const session = { access_token: encode({ alg:'HS256' })+'.'+encode({ sub:id, aud:'authenticated', exp:Math.floor(Date.now()/1000)+3600 })+'.qa',
  refresh_token:'qa', expires_in:3600, expires_at: Math.floor(Date.now()/1000)+3600, token_type:'bearer',
  user:{id,email:'qa@example.com',aud:'authenticated',role:'authenticated',user_metadata:{}} };
const rows = new Map(), saved = [];
const confirmations = {
  async propose(owner, tool, args) {
    const row = { id:randomUUID(), owner, tool, args, expires_at:new Date(Date.now()+300000).toISOString(), status:'pending' };
    rows.set(row.id,row);
    return row;
  },
  lookup: (owner, key) => rows.get(key),
  async claim(owner, key) { const r=rows.get(key); if (r.status !== 'pending') return null; r.status='executing'; return r; },
  async finish(owner,key,status,result) { Object.assign(rows.get(key),{status,result}); },
  async cancel(owner,key) { return rows.delete(key); },
};
const app=express();
app.use(express.json());
app.use('/api',createAgentRouter({
  requireAuth(req,res,next){ req.user={id}; next(); }, confirmations,
  generate:async system=>system.startsWith('Return JSON')? {summary:'اختبار العرض'} : {steps:[
    {tool:'list_tasks',args:{}},{tool:'create_task',args:{title:'مراجعة الأسبوع',attachSummary:true}},{tool:'create_goal',args:{title:'إنهاء المشروع'}},
  ]},
  supabase:{from:()=>({
    select(){return this},eq(){return this},order(){return this},limit(){return {data:[{title:'اختبار العرض'}]}},
    insert(data){saved.push(data);return {select:()=>({single:()=>({data})})}},
  })},
}));
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
let browser;
try {
  browser=await puppeteer.launch({headless:true,executablePath:process.env.BRAVE_PATH || undefined});
  for (const [width,lang] of [[390,'ar'],[1366,'en']]) {
    const page=await browser.newPage();
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.setViewport({width,height:860});
    await page.evaluateOnNewDocument((key,value,language)=>{
      localStorage.setItem(key,JSON.stringify(value));
      localStorage.setItem('locken-lang',language);
      Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>({getTracks:()=>[{stop(){}}]})});
      window.MediaRecorder=class {
        start(){ this.state='recording'; }
        stop(){ this.state='inactive';this.ondataavailable?.({data:new Blob(['test'],{type:'audio/webm'})});this.onstop?.(); }
      };
    },'sb-'+project+'-auth-token',session,lang);
    await page.setRequestInterception(true);
    page.on('request',async request=>{
      const url=new URL(request.url());
      const reply=(value,type='application/json')=>request.respond({status:200,headers:{
        'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers':'*','Content-Type':type,
      },body:typeof value==='string'?value:JSON.stringify(value)});
      if(request.method()==='OPTIONS')return reply({});
      if(url.pathname==='/api/speech/transcribe')return reply({text:'راجع مهامي'});
      if(url.pathname.startsWith('/api/agent/')){
        const res=await fetch('http://127.0.0.1:'+server.address().port+url.pathname,{method:request.method(),body:request.postData(),headers:{'content-type':'application/json'}});
        return reply(await res.text(),res.headers.get('content-type'));
      }
      if(url.pathname.startsWith('/api/'))return reply({messages:[],tasks:[],events:[],commitments:[],goals:[]});
      if(url.hostname.endsWith('supabase.co'))return reply({user:session.user});
      if(url.origin===origin || ['data:','blob:'].includes(url.protocol))return request.continue();
      return request.abort();
    });
    const open=async()=>{
      await page.waitForSelector('.agent-switch button:last-child');
      await page.click('.agent-switch button:last-child');
    };
    try {
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      await open();
      const before=saved.length;
      if(lang==='ar'){
        await page.click('.agent-record');
        await page.click('.agent-panel .record-toggle');
        await page.waitForSelector('.agent-panel [data-recording="recording"]');
        await page.click('.agent-panel .record-toggle');
        await page.waitForSelector('.agent-panel .record-send');
        assert.equal(await page.$eval('.agent-panel textarea',el=>el.value),'راجع مهامي');
        assert.equal(saved.length,before);
        await page.click('.agent-panel .record-send');
      } else {
        await page.type('.agent-panel textarea','weekly review');
        await page.click('.agent-panel .agent-primary');
      }
      await page.waitForSelector('li[aria-current] .agent-primary');
      assert.equal(saved.length,before);
      assert.equal(await page.$eval('.agent-panel',el=>el.scrollWidth<=el.clientWidth+1),true);
      await page.reload({waitUntil:'domcontentloaded'});
      await open();
      await page.waitForSelector('li[aria-current] .agent-primary');
      await page.click('li[aria-current] .agent-primary');
      await page.waitForFunction(()=>document.querySelector('li[aria-current]')?.textContent.includes('إنهاء المشروع'));
      assert.equal(saved.length,before+1);
      assert.match(saved.at(-1).notes,/اختبار العرض/);
      assert.doesNotMatch(saved.at(-1).notes,/إنهاء المشروع/);
      await page.click('li[aria-current] button:not(.agent-primary)');
      await page.waitForSelector('.agent-panel textarea');
      assert.equal(saved.length,before+1);
      assert.deepEqual(errors,[]);
      console.log(width,lang,'review, reload, approve one, stop passed');
    } catch(error) {
      console.error(errors,await page.evaluate(()=>document.body.innerText.slice(0,600)));
      throw error;
    } finally { await page.close(); }
  }
} finally { await browser?.close();server.close(); }
