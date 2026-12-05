// Synthetic display vector. Exercise the same scope-statistics and filter functions as the leaderboard.
import test from 'node:test';
import assert from 'node:assert/strict';
import stats from '../../src/investment_system/product/web_app_scope/scope-aggregate.js';

const rows = Object.freeze(Array.from({length:13}, (_,i)=>Object.freeze({
  company_id:'TEST'+String(i).padStart(2,'0'), sector_id:i<11?'a':'b', industry_id:i<6?'a1':i<11?'a2':'b1',
  // A tie spans two buckets. The last record is a reported loss with unavailable PER.
  per:i===12?null:String(i===1?1:i+1), published_rank:13-i,
})));

test('pre-filter market, sector and industry samples have distinct denominators',()=>{
  const counts = [{kind:'market'},{kind:'sector',sector:'a'},{kind:'industry',industry:'a1'}].map(scope=>{
    const group = stats.members(rows,scope);
    const {valid,mean,median,buckets} = stats.stats(group,'per');
    return [valid,mean,median,buckets?.length??0];
  });
  assert.deepEqual(counts,[[12,77/12,'6.5',10],[11,65/11,'6',10],[6,20/6,'3.5',0]]);
});

test('median and raw bounds are inclusive, deciles use unfiltered values and stable ID ties',()=>{
  const scope={kind:'market'}, saved=rows.map(r=>r.published_rank);
  const run=(...conditions)=>stats.applyFilter(rows,scope,conditions);
  const filter=(kind,extra)=>({kind,metric:'per',...extra});
  const median=run(filter('median',{side:'ge'}));
  assert.equal(median.counts.met,6);
  assert.equal(median.verdict.get('TEST12'),null);
  const buckets=stats.stats(rows,'per').buckets;
  assert.deepEqual(buckets[0],['TEST00','TEST01']);
  const selection=run(filter('range',{min:'1',max:'1'}),filter('decile',{deciles:[1]}));
  assert.deepEqual(selection.met,['TEST00','TEST01']);
  assert.equal(selection.counts.evaluable,12);
  assert.deepEqual(rows.map(r=>r.published_rank),saved);
  const industry={kind:'industry',industry:'a1'}, subset=stats.members(rows,industry);
  assert.equal(stats.usable(filter('decile',{deciles:[1]}),industry,subset).reason,'UNDER_TEN');
});
