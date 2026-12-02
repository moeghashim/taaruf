export async function exercise({mut,query,publicClient,snapshot,assert,makeFunctionReference}){
 const results=[];const adminSecret='synthetic-private-notes';
 const world=(female,mode)=>mut('runtimeFixture:world',{female,mode});
 const history=w=>query('privateDecisionNotes:forSelection',{adminSecret,...(w.interest?{interestId:w.interest}:{matchId:w.match})});
 const reject=async(fn)=>{await assert.rejects(fn);};
 const atomic=async(fn)=>{const before=await snapshot();await reject(fn);assert.deepEqual(await snapshot(),before);};
 const note={decisionNote:'  PRIVATE_REAL_REASON <script>alert(1)</script>  ',decisionRequestId:'real-request-0000001'};
 for(const female of [false,true])for(const stage of ['initial','final-brother','final-sister']){
  const w=await world(female,'initial');
  if(female){await mut('femaleInterestWorkflow:createReview',{adminSecret,interestId:w.interest,reviewTokenHash:'a'.repeat(64)});if(stage!=='initial')await mut('femaleInterestWorkflow:respond',{sessionHash:'s0',interestId:w.interest,decision:'accept'});}
  else if(stage!=='initial')await mut('applicantInterests:respondToInbound',{sessionHash:'s1',interestId:w.interest,decision:'accept'});
  const actor=stage==='initial'?(female?0:1):stage==='final-brother'?0:1;
  const name=female?(stage==='initial'?'femaleInterestWorkflow:respond':actor===0?'femaleInterestWorkflow:brotherFinal':'femaleInterestWorkflow:confirm'):(stage==='initial'?'applicantInterests:respondToInbound':'applicantInterests:giveFinalApproval');
  const action=female?(stage==='initial'?{decision:'decline'}:actor===0?{approved:false}:{confirmed:false}):stage==='initial'?{decision:'decline'}:{approved:false};
  const args={sessionHash:'s'+actor,interestId:w.interest,...action};
  for(const decisionNote of [undefined,'',' \n ','x'.repeat(2001)])await atomic(()=>mut(name,{...args,...(decisionNote===undefined?{}:{decisionNote})}));
  await atomic(()=>mut(name,{...args,sessionHash:'s2',...note}));
  await mut(name,{...args,...note});await mut(name,{...args,...note});
  const h=await history(w);assert.equal(h.length,1);assert.equal(h[0].note,note.decisionNote.trim());assert.equal(h[0].authorRegistrationId,w.people[actor]);
  for(const sessionHash of ['s0','s1','s2']){assert(!JSON.stringify(await query('applicantInterests:getDashboard',{sessionHash})).includes('PRIVATE_REAL_REASON'));assert(!JSON.stringify(await query('femaleInterestWorkflow:getDashboard',{sessionHash})).includes('PRIVATE_REAL_REASON'));}
  const state=await snapshot();delete state.privateDecisionNotes;assert(!JSON.stringify(state).includes('PRIVATE_REAL_REASON'));
  results.push({name:`Real Convex ${female?'sister':'brother'}-origin ${stage}: required/trim/atomic/retry/privacy`,result:'pass'});
 }
 for(const female of [false,true])for(const actor of [0,1]){
  const w=await world(female,'released');const base={sessionHash:'s'+actor,interestId:w.interest};
  for(const decisionNote of [undefined,'',' \n ']){await atomic(()=>mut('matches:setPausedForApplicant',{...base,paused:true,...(decisionNote===undefined?{}:{decisionNote})}));await atomic(()=>mut('applicantInterests:closeConnection',{...base,...(decisionNote===undefined?{}:{decisionNote})}));}
  await mut('matches:setPausedForApplicant',{sessionHash:'s'+(1-actor),interestId:w.interest,paused:true,decisionNote:'Counterpart pause',decisionRequestId:'counterpart-request-1'});
  const pause={...base,paused:true,...note};await mut('matches:setPausedForApplicant',pause);
  await mut('matches:setPausedForApplicant',{...base,paused:false});let before=await snapshot();await mut('matches:setPausedForApplicant',pause);assert.deepEqual(await snapshot(),before);
  await mut('applicantInterests:closeConnection',{...base,decisionNote:'Close reason',decisionRequestId:'close-request-000001'});before=await snapshot();await mut('matches:setPausedForApplicant',pause);assert.deepEqual(await snapshot(),before);
  for(const extra of [{decisionNote:'changed'},{sessionHash:'s2'},{sessionHash:'invalid'},{sessionHash:'s'+(1-actor)},{decisionRequestId:'fresh-after-close-1'}])await atomic(()=>mut('matches:setPausedForApplicant',{...pause,...extra}));
  assert.equal((await history(w)).length,3);assert.deepEqual(await history(w),await query('privateDecisionNotes:forSelection',{adminSecret,matchId:w.match}));
  results.push({name:`Real Convex released ${female?'sister':'brother'}-origin actor ${actor}: accepted no-op pause, resume/retry, close/retry, forged receipts`,result:'pass'});
 }
 for(const female of [false,true]){
  const w=await world(female,'initial');const args={sessionHash:'s'+(female?1:0),interestId:w.interest};
  await mut('applicantInterests:withdrawOutbound',args);await mut('applicantInterests:withdrawOutbound',args);assert.equal((await history(w)).length,0);assert.equal((await snapshot()).interests[0].status,'withdrawn');
  results.push({name:`Real Convex regular ${female?'sister':'brother'} withdrawal without reason produces no private history`,result:'pass'});
 }
 for(const actor of [0,1])for(const released of [false,true]){
  const w=await world(false,released?'mm-released':'mm-pending');const args={sessionHash:'s'+actor,matchId:w.match};
  if(released){for(const decisionNote of [undefined,'',' \n '])await atomic(()=>mut('matchmakerMatching:followup',{...args,status:'not_proceeding',...(decisionNote===undefined?{}:{decisionNote})}));await mut('matchmakerMatching:followup',{...args,status:'not_proceeding',...note});await mut('matchmakerMatching:followup',{...args,status:'not_proceeding',...note});assert.equal((await history(w)).length,1);await mut('matchmakerMatching:followup',{...args,status:'not_proceeding',decisionNote:'Another reason',decisionRequestId:'another-request-000001'});assert.equal((await history(w)).length,2);assert.equal((await snapshot()).matches[0].status,'contact_shared');}
  else {await mut('matchmakerMatching:withdraw',args);await mut('matchmakerMatching:withdraw',args);assert.equal((await history(w)).length,0);}
  for(const sessionHash of ['s0','s1','s2'])assert(!JSON.stringify(await query('matchmakerMatching:getMine',{sessionHash})).includes('PRIVATE_REAL_REASON'));
  results.push({name:`Real Convex matchmaker actor ${actor} ${released?'required Not proceeding appends history without closing':'withdrawal without reason/no history'}`,result:'pass'});
 }
 return results;
}
