// Tests for optin-invite.gs pure logic: node Meetup_OptIn_Form/test-optin-invite.js
const fs=require('fs'),crypto=require('crypto');
global.normEmail_=s=>String(s||'').trim().toLowerCase();
const m={exports:{}};new Function('module',fs.readFileSync(__dirname+'/optin-invite.gs','utf8').replace(/^var INVITE_VERSION/m,'var normEmail_=global.normEmail_;var INVITE_VERSION'))(m);
const X=m.exports,h=s=>crypto.createHash('sha256').update(String(s).trim().toLowerCase()).digest('hex'),A=require('assert');
let f=X.fillInvite_({first_name:'Kero',last_session:'African Data Management Community',last_date:'2026-11-26'},'OPT','UNS');
A(f.body.startsWith('Hi Kero,'));A(f.body.includes('the African Data Management Community webinar on 26 November 2026'));A(f.body.includes('OPT')&&f.body.endsWith('UNS'));A(!/\{/.test(f.body));
f=X.fillInvite_({},'O','U');A(f.body.startsWith('Hi there,'));A(f.body.includes('joining a DAMA South Africa webinar. DAMA'));
const c=[{email:'a@x.com',first_name:'A'},{email:'b@x.com'},{email:'c@x.com'},{email:'d@x.com'}];
let rows=X.mergeInvites_(c,[],{[h('b@x.com')]:true},{'c@x.com':'unsubscribed'},h);
A.deepStrictEqual(rows.map(r=>r[8]),['','sent','unsubscribed','']);A.deepStrictEqual(rows.map(r=>r[7]),[1,'','',1]);
const big=Array.from({length:60},(_,i)=>({email:i+'@y.com'}));rows=X.mergeInvites_(big,rows,{},{},h);
A.equal(rows.length,64);A.equal(rows[63][7],3);
rows.forEach(r=>r[0]=true);let p=X.pickToSend_(rows,{[h('b@x.com')]:true},{'c@x.com':'x'},h);
A.equal(p.length,25);A(!p.includes(1)&&!p.includes(2));
rows[0][8]='sent';rows=X.mergeInvites_(c,rows,{},{},h);A.equal(rows[0][8],'sent');A.equal(rows.length,64);

// 1.1.0: bounced and skip statuses survive a refresh and are never sent
let r2=X.mergeInvites_([{email:'k@x.com'},{email:'s@x.com'},{email:'z@x.com'}],[],{},{},h);
r2[0][8]='sent';r2[0][8]='bounced 5.4.1';r2[1][8]='skip: DAMA International';
r2=X.mergeInvites_([{email:'k@x.com'}],r2,{[h('k@x.com')]:true},{},h);
A.equal(r2[0][8],'bounced 5.4.1');A.equal(r2[1][8],'skip: DAMA International');A.equal(r2[2][8],'');
r2.forEach(r=>r[0]=true);A.deepStrictEqual(X.pickToSend_(r2,{},{},h),[2]);
const bl=X.bounceLines_(r2,{},h,'2026-12-21');A.equal(bl.length,1);A.equal(bl[0],h('k@x.com')+',,2026-12-21,5.4.1');
A.equal(X.bounceLines_(r2,{[h('k@x.com')]:true},h,'d').length,0);
console.log('optin-invite tests: all passed');
