/* Studyflow domain model. No browser APIs: usable in tests and both clients. */
(function (g) {
  'use strict';
  const labels = { single: '单选题', multi: '多选题', judge: '判断题', blank: '填空题', text: '简答题' };
  const uid = () => 'id-' + (g.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
  const htmlText = value => String(value || '').replace(/<br\s*\/?\s*>|<\/p>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;/gi, "'").replace(/\{\{c\d+::.*?\}\}/g, '').replace(/\u200c/g, '').trim();
  const norm = value => htmlText(value).replace(/\s+/g, ' ').trim();
  function csv(text) {
    const result = []; let row = [], cell = '', quoted = false;
    text = text.replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"' && quoted && text[i+1] === '"') { cell += '"'; i++; }
      else if (c === '"') { if (quoted || cell === '') quoted = !quoted; else cell += c; }
      else if (c === ',' && !quoted) { row.push(cell); cell = ''; }
      else if (/\r|\n/.test(c) && !quoted) { if (c === '\r' && text[i+1] === '\n') i++; row.push(cell); if (row.some(v => v.trim())) result.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (quoted) throw Error('CSV 引号未闭合，请检查文件。');
    if (cell || row.length) { row.push(cell); if (row.some(v => v.trim())) result.push(row); }
    return result;
  }
  function kind(value, stem) {
    const s = String(value || '') + ' ' + String(stem || '');
    if (/多选|多项选择|multiple|multi/.test(s)) return 'multi';
    if (/判断|是非|judge|true-false/.test(s)) return 'judge';
    if (/填空|blank/.test(s)) return 'blank';
    if (/简答|主观|论述|计算|short-answer|text/.test(s)) return 'text';
    return 'single';
  }
  function answer(raw, type, options) {
    if (raw == null || raw === '') return null;
    let decoded = String(raw).trim();
    if (/^-?\d+(\|\|-?\d+)+$/.test(decoded)) {
      decoded = decoded.split('||').map(v => String.fromCharCode(Number(v) + 64)).join('');
      if (!/^正确答案\s*[:：]/.test(decoded)) return null;
    }
    decoded = decoded.replace(/^(正确答案|参考答案|答案)\s*[:：]?\s*/, '').trim();
    if (type === 'text' || type === 'blank') return decoded ? [decoded] : null;
    if (type === 'judge' && /^(对|正确|true|√)$/i.test(decoded)) return [0];
    if (type === 'judge' && /^(错|错误|false|×)$/i.test(decoded)) return [1];
    if (!/^[A-Z\s,，、;；|]+$/i.test(decoded)) return null;
    const result = [...new Set((decoded.match(/[A-Z]/gi) || []).map(v => v.toUpperCase().charCodeAt(0)-65))].sort((a,b) => a-b);
    if (!result.length || result.some(n => n >= options.length) || type !== 'multi' && result.length !== 1) return null;
    return result;
  }
  function fromCSV(text, filename) {
    const rows = csv(text), questions = [], warnings = [];
    const header = (rows[0] || []).map(v => v.trim().toLowerCase());
    const hasHeader = header.some(v => ['题干','题目','stem','question'].includes(v));
    const col = (names, fallback) => { const i = header.findIndex(v => names.includes(v)); return hasHeader && i >= 0 ? i : fallback; };
    const si=col(['题干','题目','stem','question'],0), oi=col(['选项','options'],1), ai=col(['答案','正确答案','answer','correctanswer'],2), ti=col(['题型','type','kind'],4), xi=col(['解析','analysis'],5);
    for (let i=hasHeader?1:0; i<rows.length; i++) {
      const r=rows[i], type=kind(r[ti], r[si]);
      const stem=norm(r[si]).replace(/^\d+[.、]\s*/, '').replace(/^[（(](单选题|多选题|判断题|填空题|简答题)[）)]\s*/, '').replace(/\s*试题\s*$/, '');
      const options=(r[oi] || '').split(/\|\||\|/).map(v => norm(v).replace(/^[A-Z][.、]\s*/, '')).filter(Boolean);
      if (!stem || !['text','blank'].includes(type) && options.length<2) { warnings.push(`第 ${i+1} 行：题干或选项缺失，未导入`); continue; }
      questions.push({ id:uid(), stem, kind:type, options, key:answer(r[ai],type,options), userAnswer:null, analysis:htmlText(r[xi] || ''), answerSource:'CSV 导出字段', rawAnswer:r[ai] || '', rowNumber:i+1, originalNumber: norm(r[si]).match(/^\d+/)?.[0] || String(i+1) });
    }
    if (!questions.length) throw Error(filename+'：没有识别到可导入的题目。');
    return { name:filename.replace(/\.csv$/i,''), questions, warnings };
  }
  function fromMarkdown(text, filename='题库.md') {
    const questions=[],warnings=[];let section='',chapter='',q=null,mode='stem';
    const clean=s=>s.replace(/^\s*>\s?/,'').replace(/\*\*/g,'').trim();
    const readableMath=value=>{
      let output=String(value||'').replace(/\\\(|\\\)|\\\[|\\\]|\$/g,'');
      output=output.replace(/\\(?:mathbf|mathrm|operatorname|text)\{([^{}]*)\}/g,'$1');
      output=output.replace(/\\hat\{([^{}]+)\}/g,(_,v)=>v==='y'?'ŷ':v+'̂');
      output=output.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g,'($1)/($2)');
      output=output.replace(/\\sqrt\{([^{}]+)\}/g,'√($1)');
      const commands={'\\theta':'θ','\\alpha':'α','\\lambda':'λ','\\mu':'μ','\\sigma':'σ','\\xi':'ξ','\\phi':'φ','\\sum':'Σ','\\prod':'Π','\\log_2':'log₂','\\log':'log','\\ln':'ln','\\geq':'≥','\\leq':'≤','\\neq':'≠','\\approx':'≈','\\times':'×','\\cdots':'⋯','\\ldots':'…','\\cdot':'·','\\mid':'|','\\cup':'∪','\\cap':'∩','\\in':'∈','\\to':'→','\\partial':'∂','\\left':'','\\right':'','\\quad':' ','\\,':'','\\!':'','\\_':'_'};
      for(const [command,replacement] of Object.entries(commands))output=output.split(command).join(replacement);
      output=output.replace(/\\begin\{(?:bmatrix|pmatrix)\}/g,'[').replace(/\\end\{(?:bmatrix|pmatrix)\}/g,']').replace(/\\\\/g,'; ').replace(/&/g,' ');
      output=output.replace(/\\([A-Za-z]+)/g,'$1');
      const superscript={'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','+':'⁺','-':'⁻','T':'ᵀ','i':'ⁱ','n':'ⁿ'};
      const subscript={'0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉','i':'ᵢ','j':'ⱼ','k':'ₖ','n':'ₙ','m':'ₘ','t':'ₜ','x':'ₓ','y':'ᵧ'};
      output=output.replace(/\^\{([^{}]+)\}|\^([A-Za-z0-9+-])/g,(_,braced,single)=>{const value=braced||single;return [...value].map(char=>superscript[char]||char).join('')});
      output=output.replace(/_\{([^{}]+)\}|_([A-Za-z0-9θ])/g,(_,braced,single)=>{const value=braced||single;const rendered=[...value].map(char=>subscript[char]||char).join('');return rendered===value&&/[A-Za-zθ]/.test(value)?`₍${value}₎`:rendered});
      output=output.replace(/\\/g,'').replace(/[{}]/g,'');
      return output;
    };
    function finish(){if(!q)return;q.stem=readableMath(q.stem.join('\n').trim());if(!q.stem)return;let type=q.type;if(!type)type=q.options.length?'single':'text';if(type==='judge'&&!q.options.length)q.options=['对','错'];if(!['text','blank'].includes(type)&&q.options.length<2){warnings.push('第 '+q.originalNumber+' 题选项不足，保留为简答题');type='text'}const key=answer(q.rawAnswer,type,q.options);questions.push({id:uid(),stem:q.stem,kind:type,options:q.options.map(readableMath),key,analysis:readableMath(q.analysis.join('\n')),answerSource:'Markdown 原文答案（未经独立核验）',rawAnswer:q.rawAnswer,rowNumber:q.rowNumber,originalNumber:q.originalNumber,originalSection:section,originalChapter:chapter});}
    text.replace(/^\uFEFF/,'').split(/\r?\n/).forEach((raw,i)=>{
      const line=clean(raw);if(!line||line==='试题')return;
      const heading=line.match(/^#{1,6}\s+(.+)$/);
      const chapterHeading=heading?.[1].match(/^(第[0-9一二三四五六七八九十]+章\s*[^·—-]+?)(?:\s*[·—-].*)?$/);
      if(chapterHeading){finish();q=null;chapter=chapterHeading[1].trim();if(!/单选|多选|判断|简答|问答|填空|论述|计算/.test(heading[1])){section='';mode='stem';return}}
      if(heading&&/单选|多选|判断|简答|问答|填空|论述|计算/.test(heading[1])&&!/^\*{0,2}\d+[.、．]/.test(heading[1])){finish();q=null;section=heading[1];mode='stem';return}
      const start=line.replace(/^#{1,6}\s+/,'').match(/^\*{0,2}(\d+)[.、．)）]\*{0,2}\s+(.*)$/);
      const analysisFinished=mode==='analysis'&&q?.analysis.some(part=>/复习定位\s*[:：]/.test(part));
      const startsNextQuestion=start&&(!q||mode==='stem'||mode==='answer'||analysisFinished);
      if(startsNextQuestion){finish();q={stem:[start[2]],type:/单选|多选|判断|简答|问答|填空|论述|计算/.test(section)?kind(section.replace('问答','简答')):null,options:[],rawAnswer:'',analysis:[],rowNumber:i+1,originalNumber:start[1]};mode='stem';return}
      if(!q)return;
      if(mode==='stem'&&q.type==='judge'&&/^(正确|错误|对|错|true|false|√|×)$/i.test(line)){q.rawAnswer=line;mode='answer';return}
      const a=line.match(/^(?:正确答案|参考答案|答案)\s*[:：]\s*(.*)$/);if(a){q.rawAnswer=a[1];mode='answer';return}
      const x=line.match(/^(?:解析|答案解析)\s*[:：]\s*(.*)$/);if(x){q.analysis.push(x[1]);mode='analysis';return}
      const o=line.match(/^(?:[-*+]\s+)?([A-Z])[.、．)）]\s*(.*)$/);if(o&&mode==='stem'){q.options.push(o[2]);return}
      if(mode==='answer')q.rawAnswer+='\n'+line;else if(mode==='analysis')q.analysis.push(line);else q.stem.push(line)
    });finish();if(!questions.length)throw Error('没有识别到编号题目，请参考 Markdown 模板');return {name:filename.replace(/\.(md|markdown)$/i,''),questions,chapters:[...new Set(questions.map(question=>question.originalChapter).filter(Boolean))],warnings};
  }
  function fromJSON(text, filename) {
    const obj=JSON.parse(text), source=Array.isArray(obj)?obj:obj.questions;
    if (!Array.isArray(source)) throw Error(filename+'：应为题目数组或含 questions 的对象。');
    const questions=[], warnings=[];
    source.forEach((q,i) => {
      if (!q || typeof q !== 'object') { warnings.push(`第${i+1}项无效`); return; }
      const stem=norm(q.stem || q.question), type=kind(q.kind || q.type,stem), options=(Array.isArray(q.options)?q.options:[]).map(o=>norm(typeof o==='string'?o:o.text||'').replace(/^[A-Z][.、]\s*/,''));
      if(!stem || !['text','blank'].includes(type) && options.length<2) { warnings.push(`第${i+1}项缺少题干或选项`); return; }
      let key=q.key ?? q.answerIndices;
      if (key === undefined || key === null) key=answer(typeof q.correctAnswer==='string'?q.correctAnswer:typeof q.answer==='string'?q.answer:'',type,options);
      const valid=Array.isArray(key) && key.length && (['text','blank'].includes(type)?key.every(x=>typeof x==='string'):key.every(x=>Number.isInteger(x)&&x>=0&&x<options.length)&& (type==='multi'||key.length===1));
      questions.push({id:uid(),stem,kind:type,options,key:valid?[...key]:null,analysis:htmlText(q.analysis||''),answerSource:q.answerSource||'JSON / 页面采集',rawAnswer:q.rawAnswer||'',rowNumber:q.rowNumber||i+1,originalNumber:q.originalNumber||String(i+1),userAnswer:q.userAnswer||null,originalSection:q.section||'',originalChapter:q.originalChapter||q.chapter||''});
    });
    if (!questions.length) throw Error(filename+'：没有有效题目。');
    return { name:obj.title||obj.course?.name||filename.replace(/\.json$/i,''),questions,warnings,courseName:obj.course?.name||'',courseUrl:safeUrl(obj.course?.url),links: Array.isArray(obj.courses)?obj.courses.filter(c=>c?.name&&safeUrl(c.url)).map(c=>({name:norm(c.name),url:safeUrl(c.url)})):[] };
  }
  function matches(q, selected) {
    if (!q.key?.length) return null;
    if (['text','blank'].includes(q.kind)) return null; // Written answers use explicit self-assessment.
    return q.key.length===selected.length && new Set(selected).size===selected.length && selected.every(v=>q.key.includes(v));
  }
  function isWrong(progress) {
    if (typeof progress?.inWrong === 'boolean') return progress.inWrong;
    if (typeof progress?.lastResult === 'boolean') return progress.lastResult === false;
    return (progress?.wrong || 0) > 0;
  }
  function recordAttempt(progress, result, at=Date.now()) {
    const next={attempts:0,correct:0,wrong:0,...progress};
    next.attempts++;
    if (typeof result === 'boolean') {
      next[result ? 'correct' : 'wrong']++;
      next.lastResult=result;
      next.inWrong=!result;
    }
    next.last=at;
    return next;
  }
  function paper(questions, config, random=Math.random) {
    const kinds=Object.keys(labels), selected=new Set();
    if (!config.chapters) {
      for (const k of kinds) {
        const count=Number(config[k]||0);
        if(!Number.isInteger(count)||count<0) throw Error("题量须为非负整数");
        const pool=questions.filter(q=>q.kind===k&&(["text","blank"].includes(k)||q.key?.length));
        if(count>pool.length) throw Error(labels[k]+"仅有 "+pool.length+" 道可用题目");
        const shuffled=[...pool];
        for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
        shuffled.slice(0,count).forEach(q=>selected.add(q.id));
      }
    } else {
      for(const chapterId of Object.keys(config.chapters)){
        const cfg=config.chapters[chapterId], pool=questions.filter(q=>String(q.groupId||q.groupName||"未分类")===chapterId);
        for(const k of kinds){
          const count=Number(cfg[k]||0);
          if(!Number.isInteger(count)||count<0) throw Error("题量须为非负整数");
          if(!count) continue;
          const usable=pool.filter(q=>q.kind===k&&(["text","blank"].includes(k)||q.key?.length));
          if(count>usable.length) throw Error((pool[0]?.groupName||chapterId)+"："+labels[k]+"仅有 "+usable.length+" 道可用题目");
          usable.slice(0,count).forEach(q=>selected.add(q.id));
        }
      }
    }
    const result=questions.filter(q=>selected.has(q.id));
    if(!result.length) throw Error("请至少选择一种题型并设置题量");
    return result;
  }
  function grade(items, answers, points={}) {
    const by=Object.fromEntries(Object.keys(labels).map(k=>[k,{correct:0,wrong:0,ungraded:0,total:0}]));
    const chapters={};let score=0,max=0;
    items.forEach(q=>{
      const weight=Number.isFinite(Number(points[q.kind]))?Number(points[q.kind]):q.kind==='multi'?2:1, answer=answers[q.id];
      const result=['text','blank'].includes(q.kind)?null:matches(q,answer||[]);
      const chapter=q.groupName||'未分类';
      chapters[chapter]??={correct:0,wrong:0,ungraded:0,total:0,score:0,max:0};
      by[q.kind].total++;chapters[chapter].total++;
      if(result===true){score+=weight;max+=weight;chapters[chapter].max+=weight;by[q.kind].correct++;chapters[chapter].correct++;chapters[chapter].score+=weight;}
      else if(result===false){max+=weight;chapters[chapter].max+=weight;by[q.kind].wrong++;chapters[chapter].wrong++;}
      else {by[q.kind].ungraded++;chapters[chapter].ungraded++;}
    });
    return {score,max,by,chapters,total:items.length};
  }
  function safeUrl(url) {try{const u=new URL(url);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:'';}catch{return ''}}
  function fingerprint(q) {return [q.kind,norm(q.stem),...(q.options||[]).map(norm)].join('\u241f');}
  function questionGroups(q) {
    const refs=[...(q.groupRefs||[]),...(q.groupId?[{id:q.groupId,name:q.groupName||''}]:[])];
    return [...new Map(refs.filter(ref=>ref?.id).map(ref=>[ref.id,{id:ref.id,name:ref.name||''}])).values()];
  }
  function addQuestionGroup(q,ref) {
    if(!ref?.id)return;
    const refs=questionGroups(q);
    if(!refs.some(item=>item.id===ref.id))refs.push({id:ref.id,name:ref.name||''});
    q.groupRefs=refs;
  }
  function selectedQuestions(questions,includedGroups) {
    return questions.filter(q=>questionGroups(q).some(ref=>includedGroups?.[ref.id]!==false));
  }
  function removeQuestionGroup(questions,progress,courseId,groupId) {
    const kept=[],removedIds=[];let retained=0;
    for(const question of questions){
      if(question.courseId!==courseId||!questionGroups(question).some(ref=>ref.id===groupId)){kept.push(question);continue;}
      const remaining=questionGroups(question).filter(ref=>ref.id!==groupId);
      if(!remaining.length){removedIds.push(question.id);delete progress?.[question.id];continue;}
      if(question.groupId===groupId){question.groupId=remaining[0].id;question.groupName=remaining[0].name;}
      question.groupRefs=remaining;
      kept.push(question);retained++;
    }
    return {questions:kept,removedIds,retained};
  }
  function mergeProgress(progress,keepId,duplicateId) {
    const keep=progress?.[keepId],duplicate=progress?.[duplicateId];
    if(!duplicate)return;
    if(!keep){progress[keepId]=duplicate;delete progress[duplicateId];return;}
    const latest=(duplicate.last||0)>(keep.last||0)?duplicate:keep;
    progress[keepId]={...keep,...latest,attempts:Math.max(keep.attempts||0,duplicate.attempts||0),correct:Math.max(keep.correct||0,duplicate.correct||0),wrong:Math.max(keep.wrong||0,duplicate.wrong||0)};
    delete progress[duplicateId];
  }
  function deduplicateQuestions(questions,progress={}) {
    const unique=[],seen=new Map();let removed=0;
    for(const question of questions){
      const key=`${question.courseId||''}\u241e${fingerprint(question)}`;
      const existing=seen.get(key);
      if(!existing){seen.set(key,question);unique.push(question);continue;}
      for(const ref of questionGroups(question))addQuestionGroup(existing,ref);
      if(!existing.key?.length&&question.key?.length)existing.key=question.key;
      if(!existing.analysis&&question.analysis)existing.analysis=question.analysis;
      if(!existing.answerSource&&question.answerSource)existing.answerSource=question.answerSource;
      mergeProgress(progress,existing.id,question.id);
      removed++;
    }
    return {questions:unique,removed};
  }
  g.StudyCore={labels,uid,norm,csv,kind,answer,fromCSV,fromMarkdown,fromJSON,matches,isWrong,recordAttempt,paper,grade,safeUrl,fingerprint,questionGroups,addQuestionGroup,selectedQuestions,removeQuestionGroup,deduplicateQuestions};
  if(typeof module!=='undefined') module.exports=g.StudyCore;
})(globalThis);
