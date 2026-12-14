// ==UserScript==
// @name         书桌 Studyflow · 学习通采集助手
// @namespace    studyflow.local
// @version      1.0.0
// @description  读取本人已打开的课程链接、已批阅作业题目和可见答案，导出到书桌
// @match        *://*.chaoxing.com/*
// @match        *://*.xuexitong.com/*
// @match        *://xuexitong.com/*
// @grant        none
// ==/UserScript==

(function(g){
'use strict';
// This extractor never clicks a task, fills an answer, changes a video, or submits a form.
function collectPage(doc=document) {
 const text=el=>(el?.innerText||el?.textContent||'').replace(/\u00a0/g,' ').replace(/\s+/g,' ').trim();
 const first=(el,sels)=>{for(const s of sels){for(const n of el.querySelectorAll(s)){if(text(n))return n}}return null};
 const docs=[doc]; for(const frame of doc.querySelectorAll('iframe')){try{if(frame.contentDocument?.body) docs.push(frame.contentDocument)}catch{}}
 const warnings=[],questions=[],courses=[],seen=new Set(),seenLinks=new Set();
 for(const d of docs){
  let nodes=[...d.querySelectorAll('.mark_item,.questionLi,.TiMu,.question-list > li,[data-study-question]')];
  nodes=nodes.filter(n=>!nodes.some(other=>other!==n&&n.contains(other)));
  for(const el of nodes){
   const stemEl=first(el,['.qtContent','.mark_name','.topic-title','.Zy_TItle','.question-stem','[data-stem]']);
   if(!stemEl){warnings.push('一处题目结构未识别，已跳过');continue}
   const rawStem=text(stemEl), stem=rawStem.replace(/^\d+[.、]\s*/,'').replace(/^[（(].*?题[）)]\s*/,''), typeText=text(el.querySelector('.colorShallow,.topic-type'))+' '+rawStem;
   const kind=/多选|多项/.test(typeText)?'multi':/判断/.test(typeText)?'judge':/填空/.test(typeText)?'blank':/简答|论述|主观/.test(typeText)?'text':'single';
   let optionNodes=[...el.querySelectorAll('.mark_letter > li,.mark_letter > dd,.mark_letter > div,.stem_answer > li,.stem_answer > div,.topic-options > li,.topic-options > div,.option-item,[data-option]')];
   const options=optionNodes.map(n=>text(n).replace(/^[A-Z][.、\s]*/, '')).filter(Boolean);
   if(!['text','blank'].includes(kind)&&options.length<2){warnings.push('未完整识别选项：'+stem.slice(0,28));continue}
   const correctEl=first(el,['[data-role="correct-answer"]','.correct-answer','.mark_answer .mark_key .colorGreen','.correctAnswerBx','.correctAnswer','.rightAnswer']);
   const userEl=first(el,['[data-role="user-answer"]','.myAnswerBx','.mark_answer .mark_key .colorDeep','.my-answer']);
   const correct=text(correctEl).replace(/^(正确答案|参考答案|答案)\s*[:：]?\s*/,''), userAnswer=text(userEl);
   let key=null;
   if(['text','blank'].includes(kind)) key=correct?[correct]:null;
   else if(kind==='judge'&&/^(对|正确|√|true)$/i.test(correct))key=[0];
   else if(kind==='judge'&&/^(错|错误|×|false)$/i.test(correct))key=[1];
   else if(/^[A-Z,，、;；\s]+$/i.test(correct)&&correct){key=[...new Set((correct.match(/[A-Z]/gi)||[]).map(v=>v.toUpperCase().charCodeAt(0)-65))].sort((a,b)=>a-b);if(key.some(v=>v>=options.length)||kind!=='multi'&&key.length!==1)key=null}
   const analysis=text(first(el,['.qtAnalysis','.mark_analysis','.answerKeyBx','.analysisDiv .analysis','.answer-analysis']));
   const token=kind+'|'+stem+'|'+options.join('|');if(seen.has(token))continue;seen.add(token);
   questions.push({kind,stem,options,key,userAnswer,analysis,rowNumber:questions.length+1,answerSource:correct?'学习通页面明确显示的正确答案':'页面未公开标准答案'});
  }
  for(const a of d.querySelectorAll('a[href]')){try{const u=new URL(a.getAttribute('href'),d.baseURI);if(!/(^|\.)chaoxing\.com$|(^|\.)xuexitong\.com$/.test(u.hostname))continue;if(!/course|studentcourse|mycourse|clazz|knowledge|mooc2/i.test(u.href))continue;let name=text(a);if(name.length<2||name.length>100||seenLinks.has(u.href))continue;seenLinks.add(u.href);courses.push({name,url:u.href})}catch{}}
 }
 if(doc.querySelectorAll('iframe').length>docs.length-1) warnings.push('跨域内嵌页未读取：请在该题目详情页打开采集助手。');
 if(!questions.length)warnings.push('本页没有完整题目；可导入识别出的课程链接。请打开已批阅作业详情采集题目。');
 return {format:'studyflow-page-v1',title:doc.title||'学习通作业',course:{name:doc.querySelector('[data-course-name]')?.getAttribute('data-course-name')||'',url:doc.location?.href||''},extractedAt:new Date().toISOString(),courses,questions,warnings};
}
g.collectStudyPage=collectPage;
})(globalThis);

(function(){'use strict';if(window.top!==window.self||document.querySelector('[data-studyflow-helper]'))return;const b=document.createElement('button');b.dataset.studyflowHelper='true';b.textContent='书桌 · 采集本页';Object.assign(b.style,{position:'fixed',right:'18px',bottom:'25px',zIndex:'2147483647',border:'0',borderRadius:'12px',padding:'14px 18px',background:'#6e53cb',color:'#fff',font:'600 13px sans-serif',boxShadow:'0 6px 22px #0003'});b.onclick=()=>{const data=collectStudyPage();if(!data.questions.length&&!data.courses.length){alert(data.warnings.join('\n'));return}const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='学习通作业-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);alert('已采集 '+data.questions.length+' 道题、'+data.courses.length+' 个课程入口。请在书桌导入 JSON。'+(data.warnings.length?'\n'+data.warnings.join('\n'):''))};document.documentElement.append(b)})();