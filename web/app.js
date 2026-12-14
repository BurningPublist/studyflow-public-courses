/* Studyflow UI: same local application in web/PWA and Android. */
'use strict';
const C=StudyCore;
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iconPaths={book:'M4 4h6c2 0 2 1 2 1s0-1 2-1h6v15h-6c-2 0-2 1-2 1s0-1-2-1H4z M12 5v15',home:'M3 10 12 3l9 7v10h-6v-6H9v6H3z',layers:'m3 7 9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4',check:'m5 12 4 4L19 6',arrow:'M5 12h14m-5-5 5 5-5 5',link:'M9 15l6-6 M8 17l-1 1a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0 M16 7l1-1a4 4 0 1 1 6 6l-5 5a4 4 0 0 1-6 0',plus:'M12 4v16 M4 12h16',download:'M12 3v12m-5-5 5 5 5-5 M4 17v4h16v-4',file:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6',spark:'m12 2 2.8 6.5L21 11l-6.2 3.2L12 21l-2.8-6.8L3 11l6.2-2.5z'};
const I=name=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${iconPaths[name]||iconPaths.book}"/></svg>`;
const S={page:'home',courseId:'',tab:'groups',groupId:'all',query:'',kind:'all',practiceMode:'practice',onlyWrong:false,wrongIds:[],index:0,selections:{},written:{},checked:{},modal:null,imports:[],importErrors:[],video:null,result:null,resultWrongOnly:false,resultNavOpen:false,resultSelectedIndex:0,importTarget:'',importChapters:{},deleteGroupId:''};
let db,handle=null,saveQueue=Promise.resolve(),active=null,installPrompt=null,syncUser=null,syncRevision=0,syncEnabled=false,syncTimer=null,syncBusy=false,syncDirty=false,syncCloud=null,syncStage='account',syncStatus='';
const root=$('#app');
new MutationObserver(updateSyncButton).observe(root,{childList:true,subtree:true});
window.addEventListener('dragover',e=>{if([...e.dataTransfer?.types||[]].includes('Files'))e.preventDefault()});
window.addEventListener('drop',e=>{if([...e.dataTransfer?.types||[]].includes('Files'))e.preventDefault()});
const qs=()=>db.questions.filter(q=>q.courseId===S.courseId);
const course=()=>db.courses.find(c=>c.id===S.courseId);
function deduplicateCourseQuestions(courseId){const result=C.deduplicateQuestions(db.questions.filter(q=>q.courseId===courseId),db.progress);if(result.removed){const keep=new Set(result.questions.map(q=>q.id));db.questions=db.questions.filter(q=>q.courseId!==courseId||keep.has(q.id))}return result.removed}
function deduplicateAllQuestions(){const result=C.deduplicateQuestions(db.questions,db.progress);if(result.removed)db.questions=result.questions;return result.removed}
function tell(message){$('#notice').textContent=message;clearTimeout(tell.timer);tell.timer=setTimeout(()=>$('#notice').textContent='',3600)}
function syncLabel(){return syncUser?syncStatus||'账号同步':'登录与同步'}
function updateSyncButton(){const button=$('[data-action="sync-open"]'),label=syncLabel();if(button&&button.textContent!==label)button.textContent=label}
async function openStore(){try{return await new Promise((resolve,reject)=>{const r=indexedDB.open('studyflow-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}catch{return null}}
async function readStore(){if(!handle)return null;return new Promise(resolve=>{const r=handle.transaction('state').objectStore('state').get('library');r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>resolve(null)})}
function persist(){saveQueue=saveQueue.catch(()=>{}).then(()=>new Promise((resolve,reject)=>{if(!handle){try{localStorage.setItem('studyflow-v1',JSON.stringify(db));resolve()}catch{tell('保存失败，请导出备份');reject(Error('storage'))}return}const tx=handle.transaction('state','readwrite');tx.objectStore('state').put(db,'library');tx.oncomplete=resolve;tx.onerror=()=>{tell('保存失败，请导出备份');reject(tx.error)}})).then(()=>{scheduleCloudSave()});return saveQueue}
function groups(){const refs=new Map();for(const q of qs())for(const ref of C.questionGroups(q))if(!refs.has(ref.id))refs.set(ref.id,{id:ref.id,name:ref.name});return [...refs.values()].map(g=>({...g,total:qs().filter(q=>C.questionGroups(q).some(ref=>ref.id===g.id)).length,enabled:course()?.includedGroups?.[g.id]!==false}))}
function selectedCourseQuestions(){return C.selectedQuestions(qs(),course()?.includedGroups||{})}
function groupDeletionSummary(groupId){const group=groups().find(item=>item.id===groupId);if(!group)return null;const items=qs().filter(question=>C.questionGroups(question).some(ref=>ref.id===groupId));const shared=items.filter(question=>C.questionGroups(question).length>1).length;return{name:group.name,total:items.length,shared,removed:items.length-shared}}
function pool(){return qs().filter(q=>{const refs=C.questionGroups(q),included=refs.some(ref=>course()?.includedGroups?.[ref.id]!==false);return(S.practiceIncludedOnly!==true||included)&&(S.groupId==='all'||refs.some(ref=>ref.id===S.groupId))&&(S.kind==='all'||q.kind===S.kind)&&(!S.onlyWrong||S.wrongIds.includes(q.id))&&(!S.query||(q.stem+q.options.join(' ')).toLowerCase().includes(S.query.toLowerCase()))})}
function current(){return pool()[S.index]}
function title(){return S.page==='home'?'我的书桌':S.page==='connect'?'学习通连接':S.page==='review'?'复习记录':S.page==='result'?'考试成绩':course()?.name||'课程'}
function navButtons(){return [['home','home','我的书桌'],['course','layers','课程书架'],['review','check','复习记录'],['connect','link','学习通连接']].map(([page,ico,label])=>`<button data-nav="${page}" class="${S.page===page||page==='course'&&S.page==='result'?'active':''}">${I(ico)}${label}</button>`).join('')}
function render(){if(active){root.innerHTML=examView();return}root.innerHTML=`<div class="shell"><aside class="rail"><div class="brand">${I('book')}<div>书桌<small>STUDYFLOW</small></div></div><nav>${navButtons()}</nav><div class="rail-label">MY COURSES</div>${db.courses.map(c=>`<button class="rail-course" data-course="${esc(c.id)}"><span class="course-dot"></span>${esc(c.name)}</button>`).join('')}<div class="rail-bottom"><b>Stay curious.</b>资料与进度保存在此设备<br>登录后可跨设备同步<br><small>网页版本 2026.12.07</small></div></aside><div class="content"><header class="top"><div class="crumb">Workspace <span>/</span> <span>${esc(title())}</span></div><div class="tools"><button class="btn quiet" data-action="sync-open">${syncUser?esc(syncStatus||'账号同步'):'登录与同步'}</button><button class="btn quiet desktop-only" data-action="export">${I('download')}备份</button><button class="btn" data-action="import">${I('plus')}导入作业</button><button class="btn primary" data-action="new-course">新建课程</button></div></header><main class="page">${mainView()}</main></div><nav class="bottom-nav">${navButtons()}</nav></div>${S.modal?modalView():''}<input type="file" class="sr-only" id="imports" accept=".csv,.json,.md,.markdown" multiple><input type="file" class="sr-only" id="video-file" accept="video/*">`}
function header(h,p,right=''){return `<div class="heading"><div><h1>${esc(h)}</h1><p>${esc(p)}</p></div>${right}</div>`}
function mainView(){if(S.page==='home')return homeView();if(S.page==='connect')return connectView();if(S.page==='review')return reviewView();if(S.page==='result')return resultView();return courseView()}
function homeView(){const total=db.questions.length,attempted=Object.values(db.progress).filter(p=>p.attempts).length;return `${header('把所学，慢慢变成自己的。','从一份作业开始，留一点时间给今天的自己。',`<span class="date-note">${new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})}</span>`)}<section class="hero"><div><h2>A little progress,<br>every day.</h2><p>课程、作业和复习，都有一个安静的位置。</p><button class="btn primary" data-action="continue">继续复习 ${I('arrow')}</button></div><div class="book-art" aria-hidden="true"><div class="book-stack"></div></div></section><div class="section-heading"><h2>你的课程</h2><small>${db.courses.length} COURSES</small></div><div class="course-grid">${db.courses.map(courseCard).join('')}<button class="course-card add-card" data-action="new-course"><div class="course-symbol purple">${I('plus')}</div><h3>留一个位置，给新知识。</h3><p>新建课程，再导入它的作业与题目。</p></button></div><div class="strip"><div><b>${total}</b>来自作业的题目</div><div><b>${attempted}</b>已经练习</div><div><b>${db.questions.filter(q=>q.key?.length).length}</b>可核对的答案</div></div>`}
function courseCard(c){const items=db.questions.filter(q=>q.courseId===c.id),included=C.selectedQuestions(items,c.includedGroups||{}),done=included.filter(q=>db.progress[q.id]?.attempts).length,groupCount=new Set(items.flatMap(q=>C.questionGroups(q).map(ref=>ref.id))).size;return `<button class="course-card course-color" data-course="${esc(c.id)}"><div class="course-symbol">${I('book')}</div><h3>${esc(c.name)}</h3><p>${groupCount} 个题组 · 纳入 ${included.length}/${items.length} 道${c.url?' · 已保存课程入口':''}</p><div class="card-bar"><span style="width:${included.length?done/included.length*100:0}%"></span></div><div class="card-tail"><span>纳入题库进度 ${done}/${included.length}</span>${I('arrow')}</div></button>`}
function courseView(){if(!course())return `${header('课程书架','选择一门课，开始今天的学习。')}<div class="course-grid">${db.courses.map(courseCard).join('')}</div>`;course().includedGroups??={};const tabs=[['groups','作业题组'],['practice','练习'],['guide','考点卡'],['exam','模拟考试'],['materials','课程材料']];return `${header(course().name,`${groups().length} 个题组 · ${selectedCourseQuestions().length}/${qs().length} 道纳入总题库 · 按原始资料顺序整理`,`<div class="course-actions"><button class="btn quiet" data-action="rename">重命名</button><button class="btn quiet danger" data-action="delete-course">删除课程</button></div>`)}<div class="switches">${tabs.map(([k,label])=>`<button data-tab="${k}" class="${S.tab===k?'active':''}">${label}</button>`).join('')}</div>${S.tab==='practice'?practiceView():S.tab==='guide'?guideView():S.tab==='exam'?examSetup():S.tab==='materials'?materialsView():groupView()}`}
function groupView(){const allGroups=groups(),enabled=allGroups.filter(g=>g.enabled),includedCount=selectedCourseQuestions().length;return `<div class="two-col"><section class="sheet"><div class="section-heading"><div><h2>课程总题库</h2><small class="muted">已选 ${enabled.length}/${allGroups.length} 个分类 · ${includedCount} 道不重复题目</small></div><div class="group-actions"><button class="btn quiet" data-action="practice-all">全部题目 · ${qs().length}</button><button class="btn soft" data-action="practice-all-included">已选分类 · ${includedCount}</button></div></div><p class="muted">同一道题可以归入多个分类，但题目与进度只保存一份。</p>${allGroups.map(g=>`<div class="folder-row group-manage"><button class="folder-open" data-group="${esc(g.id)}"><span class="folder-icon">${I('file')}</span><span class="folder-text"><strong>${esc(g.name)}</strong><small>${g.total} 道题 · 保留原题序</small></span></button><label class="include-toggle"><input type="checkbox" data-include-group="${esc(g.id)}" ${g.enabled?'checked':''}><span>加入课程总题库</span></label><button class="btn quiet danger group-delete" data-delete-group="${esc(g.id)}" aria-label="删除作业 ${esc(g.name)}">删除</button></div>`).join('')||`<div class="empty">这一门课还没有题目。<br><button class="btn soft" data-action="import">导入 MD / CSV / JSON</button></div>`}</section><aside class="side-note"><div class="side-block"><h3>YOUR LEARNING SPACE</h3>每份作业独立成为一个分类。同一道题可以出现在多个分类中，练习和错题只记一份。</div><div class="side-block"><h3>答案来源</h3>${qs().filter(q=>q.key?.length).length} 道已识别答案<br>${qs().filter(q=>!q.key?.length).length} 道答案待补充</div><div class="side-block"><button class="btn full" data-action="connect-course">连接学习通 ${I('link')}</button></div></aside></div>`}
function practiceView(){const items=pool(),q=current(),reciting=S.practiceMode==='recite',included=selectedCourseQuestions().length,total=qs().length;return `<div class="practice-mode" role="group" aria-label="练习模式"><button type="button" data-practice-mode="practice" aria-pressed="${!reciting}" class="${!reciting?'active':''}">刷题</button><button type="button" data-practice-mode="recite" aria-pressed="${reciting}" class="${reciting?'active':''}">背题</button></div><div class="filter scope-switch" aria-label="练习范围"><button class="btn ${S.practiceIncludedOnly?'soft':''}" data-action="practice-all-included">已选分类 · ${included} 题</button><button class="btn ${!S.practiceIncludedOnly?'soft':''}" data-action="practice-all">全部课程 · ${total} 题</button><select id="group-select" class="input" aria-label="按分类筛选"><option value="all">${S.practiceIncludedOnly?'全部已选分类':'全部课程分类'}</option>${groups().filter(g=>!S.practiceIncludedOnly||g.enabled).map(g=>`<option value="${esc(g.id)}" ${g.id===S.groupId?'selected':''}>${esc(g.name)} · ${g.total}题${g.enabled?'':'（未纳入）'}</option>`).join('')}</select><select id="kind-select" class="input" aria-label="题型筛选"><option value="all">所有题型</option>${Object.entries(C.labels).map(([k,v])=>`<option value="${k}" ${k===S.kind?'selected':''}>${v}</option>`).join('')}</select><button class="btn ${S.onlyWrong?'soft':''}" data-action="wrong-toggle">${S.onlyWrong?'错题筛选中':'只看错题'}</button></div>${!q?`<div class="sheet empty">当前没有匹配题目。<button class="btn quiet" data-action="practice-all-included">重置为已选分类</button></div>`:`<div class="two-col"><article class="sheet"><div class="q-header"><span>${C.labels[q.kind]} <span style="padding:0 8px;color:#d7cfde">/</span> 第 ${q.originalNumber||q.rowNumber} 题</span><span>${S.index+1} OF ${items.length}</span></div><div class="q-progress"><span style="width:${(S.index+1)/items.length*100}%"></span></div><h2 class="stem">${esc(q.stem)}</h2>${answerArea(q)}${reciting?reciteAnswer(q):S.checked[q.id]?feedback(q):''}<div class="q-actions"><button class="btn" data-action="prev" ${S.index===0?'disabled':''}>上一题</button>${reciting?'':`<button class="btn primary" data-action="check">${S.checked[q.id]?'重新核对':'核对答案'}</button>`}<button class="btn" data-action="next" ${S.index===items.length-1?'disabled':''}>下一题 ${I('arrow')}</button></div><p class="note">${esc(q.groupName)} · 原文件第 ${q.rowNumber} 行<br>来源：${esc(q.answerSource||'导入资料')} <button class="btn quiet" data-action="edit-answer">修正答案</button></p></article><aside class="side-note"><div class="side-block"><h3>YOUR PROGRESS</h3><div class="progress-number">${S.index+1}<small style="font:12px sans-serif;color:#baa9c8"> / ${items.length}</small></div>当前范围：${S.practiceIncludedOnly?'已选分类':'全部课程'}${S.groupId==='all'?'':` · ${esc(groups().find(g=>g.id===S.groupId)?.name||'所选分类')}`}</div><div class="side-block"><h3>题号导航</h3><div class="number-grid">${items.map((v,i)=>`<button data-jump="${i}" class="${i===S.index?'current':db.progress[v.id]?.attempts?'done':''}" aria-label="跳转第${i+1}题">${i+1}</button>`).join('')}</div></div></aside></div>`}`}
function answerArea(q,exam=false){
  const reciting=!exam&&S.practiceMode==='recite';
  if(['text','blank'].includes(q.kind)){
    if(reciting)return '';
    return `<label class="sr-only" for="written">我的回答</label><textarea id="written" class="input full written" placeholder="${exam?'填写本题回答…':'先写下你的回答，再展开参考答案…'}">${esc((exam?active.answers[q.id]:S.written[q.id])||'')}</textarea>`;
  }
  const chosen=exam?active.answers[q.id]||[]:S.selections[q.id]||[];
  return `<div class="options">${q.options.map((option,index)=>{
    const content=`<span class="letter">${String.fromCharCode(65+index)}</span><span>${esc(option)}</span>`;
    if(reciting){
      const correct=q.key?.includes(index);
      return `<div class="option recite-option ${correct?'is-key':''}">${content}${correct?'<span class="recite-key-label">答案</span>':''}</div>`;
    }
    return `<button class="option ${chosen.includes(index)?'selected':''}" data-${exam?'exam-choice':'choice'}="${index}" aria-pressed="${chosen.includes(index)}">${content}</button>`;
  }).join('')}</div>`;
}
function reciteAnswer(q){
  const written=['text','blank'].includes(q.kind);
  const answer=q.key?.length?(written?q.key.map(esc).join('；'):q.key.map(index=>String.fromCharCode(65+index)+'. '+esc(q.options[index])).join('<br>')):'暂无参考答案';
  return `<div class="answer-box neutral recite-answer"><strong>参考答案</strong><br>${answer}${q.analysis?`<br><br>解析：${esc(q.analysis)}`:''}</div>`;
}
function feedback(q){if(!q.key?.length)return `<div class="answer-box neutral">这道题未提供可靠标准答案，已记录作答，不计入正确率。请核对老师讲解后补充。</div>`;const written=['text','blank'].includes(q.kind),ok=C.matches(q,S.selections[q.id]||[]);return `<div class="answer-box ${written?'neutral':ok?'ok':'bad'}"><strong>${written?'参考答案 · 请自行比对':ok?'回答正确':'再看一眼，答案不完全一致'}</strong><br>${written?q.key.map(esc).join('；'):q.key.map(i=>String.fromCharCode(65+i)+'. '+esc(q.options[i])).join('<br>')}${q.analysis?`<br><br>解析：${esc(q.analysis)}`:''}</div>`}
function guideView(){const relevant=course()?.id==='literature-search'?db.guide:db.guide.filter(g=>g.courseId===S.courseId);return `<div class="two-col"><section class="sheet"><div class="section-heading"><h2>把考点，读明白。</h2><button class="btn quiet" data-action="print">打印 / PDF</button></div>${relevant.length?relevant.map((g,i)=>`<details class="guide-entry"><summary>${String(i+1).padStart(2,'0')} &nbsp; ${esc(g.title)}</summary><p>${esc(g.answer)}</p><small>${esc(g.confidence)} · ${esc(g.source)}</small></details>`).join(''):`<div class="empty">这门课还没有问答考点。<br>已导入题目的参考答案可在练习中查看。</div>`}</section><aside class="side-note"><div class="side-block"><h3>READ & RECALL</h3>先回忆，再展开。<br>文献检索的 Word 提纲整理在这里，不会改造成选择题。</div><div class="side-block"><h3>待核实的内容</h3>学校 IP 范围、平台版本字段和指定资源按课堂材料复核。没有资料支持的答案会明确标记。</div></aside></div>`}
function examSetup(){const included=selectedCourseQuestions(),includedGroups=groups().filter(g=>g.enabled),kinds=Object.keys(C.labels),defaults={single:50,multi:15,judge:20,blank:0,text:0},targets={...defaults,...course().examCounts},points={single:1,multi:2,judge:1,blank:1,text:1,...course().examPoints},resume=db.activeExam?.courseId===S.courseId?`<button class="btn soft full" data-action="resume-exam" style="margin:0 0 12px">继续上次的模拟考试（${db.activeExam.index+1}/${db.activeExam.items.length}）</button>`:'';return `<div class="exam-config"><section class="sheet">${resume}<h2>配置本次模拟考试</h2><p class="muted">从课程总题库（${includedGroups.length}/${groups().length} 个已选题组）随机抽题。选择题型，设置题量和每题分值。</p><div class="exam-rows">${kinds.map(k=>{const n=included.filter(q=>q.kind===k&&(['text','blank'].includes(k)||q.key?.length)).length,count=Math.min(n,Math.max(0,Number(targets[k])||0));return `<label class="exam-row"><span><input type="checkbox" class="type-toggle" data-kind="${k}" ${count?'checked':''} ${!n?'disabled':''}><b>${C.labels[k]}</b><small>${n} 道可用${['text','blank'].includes(k)?' · 填写作答，暂不自动评分':''}</small></span><input class="input exam-count" type="number" min="0" max="${n}" value="${count}" aria-label="${C.labels[k]}题量" data-kind="${k}" ${!n?'disabled':''}><input class="input exam-point" type="number" min="0" step="0.5" value="${points[k]}" aria-label="${C.labels[k]}每题分值" data-point="${k}" title="每题分值"></label>`}).join('')}</div><p class="note">题型、题量与分值会随修改自动保存到本课程，下次进入仍可继续使用。主观题不自动评分，不计入客观题得分。开考后按题型分组展示，题目随机抽取且不重复，考试中可返回、跳题或退出。</p><button class="btn primary full" data-action="start-exam" ${!included.length?'disabled':''}>开始模拟考试 ${I('arrow')}</button></section><aside class="side-note"><div class="side-block"><h3>全课程随机抽题</h3>抽题范围为已勾选的 ${includedGroups.length} 个题组，共 ${included.length} 道题。没有可靠答案的客观题不参加抽题。</div><div class="side-block"><h3>章节薄弱分析</h3>交卷后按题目来源章节统计正确、错误和待评数量。填空、简答暂不自动评分。</div></aside></div>`}
function examView(){const q=active.items[active.index],points=active.points||{};const point=Number.isFinite(Number(points[q.kind]))?Number(points[q.kind]):q.kind==='multi'?2:1;return `<div class="exam-shell"><header class="exam-top"><div class="brand">${I('book')}书桌<small>EXAM MODE</small></div><div class="exam-controls"><span class="micro muted">${active.index+1} / ${active.items.length}</span><button class="btn quiet" data-action="exam-exit">退出模拟</button></div></header>${header('留一点时间，检验自己。',`${active.courseName} · ${C.labels[q.kind]} · 本题 ${point} 分`)}<article class="sheet"><div class="q-progress"><span style="width:${(active.index+1)/active.items.length*100}%"></span></div><div class="tag">第 ${active.index+1} 题</div><h2 class="stem">${esc(q.stem)}</h2>${answerArea(q,true)}<div class="q-actions"><button class="btn" data-action="exam-prev" ${active.index===0?'disabled':''}>上一题</button><span class="muted">${q.kind==='multi'?'多选：完全一致才得分':'模拟考试可随时返回修改'}</span><button class="btn primary" data-action="exam-next">${active.index===active.items.length-1?'交卷':'下一题'} ${I('arrow')}</button></div></article><aside class="exam-question-nav"><span>题目导航</span><div>${active.items.map((item,i)=>`<button class="${i===active.index?'current':''} ${active.answers[item.id]?.length?'answered':''}" data-exam-jump="${i}" aria-label="跳转第${i+1}题">${i+1}</button>`).join('')}</div></aside></div>`}
function resultQuestionNav(r){const kinds=['single','multi','judge','blank','text'],details=r.details||[],wrong=details.map((d,i)=>d.result===false?i:-1).filter(i=>i>=0),at=wrong.indexOf(S.resultSelectedIndex),counter=wrong.length?`错题 ${at<0?0:at+1}/${wrong.length}`:'没有错题';return `<section class="result-number-preview ${S.resultNavOpen?'is-open':''} ${S.resultWrongOnly?'is-wrong-only':''}" data-result-nav><div class="result-nav-toolbar"><button class="result-nav-mobile-toggle" data-action="result-nav-toggle" aria-expanded="${S.resultNavOpen}">题号预览 <small>${wrong.length} 道错题</small></button><button class="result-wrong-toggle ${S.resultWrongOnly?'active':''}" data-action="result-wrong-toggle" aria-pressed="${S.resultWrongOnly}">${S.resultWrongOnly?'显示全部题目':'只看错题'}</button><div class="result-nav-stepper"><button class="btn" data-action="result-prev-wrong" ${!wrong.length||at<=0?'disabled':''}>上一错题</button><span data-result-counter>${counter}</span><button class="btn" data-action="result-next-wrong" ${!wrong.length||at>=wrong.length-1?'disabled':''}>下一错题</button></div></div><div class="result-number-content"><div class="result-number-legend"><span class="is-correct">正确</span><span class="is-wrong">错误</span><span class="is-ungraded">待自评</span></div>${kinds.map(kind=>{const items=details.map((d,index)=>({d,index})).filter(({d})=>d.item.kind===kind);if(!items.length)return '';return `<div class="result-number-group"><h3>${esc(C.labels[kind])}<small>${items.length} 题 · ${items.filter(({d})=>d.result===false).length} 错</small></h3><div class="result-number-list">${items.map(({d,index})=>{const state=d.result===true?'is-correct':d.result===false?'is-wrong':d.result===null?'is-ungraded':'is-ungraded',status=d.result===true?'正确':d.result===false?'错误':'待自评';return `<button class="result-number ${state} ${S.resultSelectedIndex===index?'is-current':''}" data-result-jump="${index}" data-result-state="${state}" aria-label="跳转第 ${index+1} 题，${C.labels[kind]}，${status}">${index+1}</button>`}).join('')}</div></div>`}).join('')}</div></section>`}
function applyResultNavigator(){const nav=$('[data-result-nav]');if(!nav)return;nav.classList.toggle('is-wrong-only',S.resultWrongOnly);nav.classList.toggle('is-open',S.resultNavOpen);const filter=nav.querySelector('[data-action="result-wrong-toggle"]');if(filter){filter.classList.toggle('active',S.resultWrongOnly);filter.setAttribute('aria-pressed',String(S.resultWrongOnly));filter.textContent=S.resultWrongOnly?'显示全部题目':'只看错题'}const mobile=nav.querySelector('[data-action="result-nav-toggle"]');if(mobile)mobile.setAttribute('aria-expanded',String(S.resultNavOpen));nav.querySelectorAll('.result-number-group').forEach(group=>{group.hidden=S.resultWrongOnly&&!group.querySelector('.result-number.is-wrong')});document.querySelectorAll('.result-question[data-result-state]').forEach(card=>{card.hidden=S.resultWrongOnly&&card.dataset.resultState!=='wrong'});updateResultStepper()}
function updateResultStepper(){const nav=$('[data-result-nav]'),r=S.result||db.history[0];if(!nav||!r)return;const wrong=(r.details||[]).map((d,i)=>d.result===false?i:-1).filter(i=>i>=0),at=wrong.indexOf(S.resultSelectedIndex),counter=nav.querySelector('[data-result-counter]'),prev=nav.querySelector('[data-action="result-prev-wrong"]'),next=nav.querySelector('[data-action="result-next-wrong"]');if(counter)counter.textContent=wrong.length?`错题 ${at<0?0:at+1}/${wrong.length}`:'没有错题';if(prev)prev.disabled=!wrong.length||at<=0;if(next)next.disabled=!wrong.length||at>=wrong.length-1;nav.querySelectorAll('.result-number').forEach(button=>button.classList.toggle('is-current',Number(button.dataset.resultJump)===S.resultSelectedIndex))}
function jumpToResultQuestion(index){const target=$(`#result-question-${index}`);if(!target)return;S.resultSelectedIndex=index;if(innerWidth<=560)S.resultNavOpen=false;applyResultNavigator();target.scrollIntoView({behavior:'smooth',block:'start'});target.focus({preventScroll:true})}
function moveToWrongQuestion(direction){const wrong=(S.result?.details||[]).map((d,i)=>d.result===false?i:-1).filter(i=>i>=0);if(!wrong.length)return;let at=wrong.indexOf(S.resultSelectedIndex);const next=at<0?(direction>0?0:wrong.length-1):Math.max(0,Math.min(wrong.length-1,at+direction));jumpToResultQuestion(wrong[next])}
function resultView(){
 const r=S.result||db.history[0];if(!r)return `${header('考试成绩','没有可显示的考试记录。')}`;
 const rows=Object.entries(r.chapters||{}).sort((a,b)=>{const rate=v=>v.total===v.ungraded?2:v.correct/(v.total-v.ungraded);return rate(a[1])-rate(b[1])});
 const details=(r.details||[]).map((d,i)=>{const item=d.item,answer=d.answer||[],result=d.result,answerText=values=>['text','blank'].includes(item.kind)?(values.join('')||'未作答'):values.length?values.map(v=>item.options[v]||String(v)).join('；'):'未作答';const correctText=item.key?.length?answerText(item.key):'暂无标准答案',point=Number(r.points?.[item.kind]??(item.kind==='multi'?2:1)),state=result===true?'correct':result===false?'wrong':'ungraded';return `<article id="result-question-${i}" tabindex="-1" data-result-state="${state}" class="result-question is-${state}"><div class="result-question-head"><strong>第 ${i+1} 题 · ${esc(C.labels[item.kind])} · ${esc(item.groupName||'未分类')} · ${point} 分</strong><span>${result===true?'回答正确':result===false?'回答错误':'待自评'}</span></div><h3>${esc(item.stem)}</h3>${item.options?.length?`<div class="result-options">${item.options.map((option,n)=>`<div class="result-option ${item.key?.includes(n)?'is-key':''} ${answer.includes(n)?'is-picked':''}"><b>${String.fromCharCode(65+n)}.</b> ${esc(option)}${item.key?.includes(n)?' · 标准答案':''}${answer.includes(n)?' · 你的选择':''}</div>`).join('')}</div>`:''}<p><b>你的作答：</b>${esc(answerText(answer))}</p><p><b>参考答案：</b>${esc(correctText)}</p>${item.analysis?`<p><b>解析：</b>${esc(item.analysis)}</p>`:''}</article>`}).join('');
 return `${header('模拟考试结果','本次考试已完成，下面是成绩、章节分析和逐题作答明细。')}<section class="sheet"><span class="tag">${esc(r.courseName)}</span><div class="grade">${r.score}<small> / ${r.max}</small></div><div class="stats-line">${Object.entries(r.by).filter(([,v])=>v.total).map(([k,v])=>`<span>${C.labels[k]} <b>${v.correct}/${v.total}</b>${v.ungraded?` · 待自评 ${v.ungraded}`:''}</span>`).join('')}</div><p class="note">客观题得分 ${r.score}/${r.max}。本次分值：${Object.entries(r.points||{}).map(([k,v])=>`${C.labels[k]} ${v} 分/题`).join(' · ')}；主观题不自动评分，需自行核对。多选必须完全一致。</p><h2 class="dashboard-title">章节薄弱情况</h2><div class="chapter-dashboard">${rows.map(([name,v])=>{const graded=v.total-v.ungraded,rate=graded?Math.round(v.correct/graded*100):null;return `<div class="chapter-result"><div class="chapter-result-head"><strong>${esc(name)}</strong><span>${rate===null?'待自评':`${rate}% 正确率`} · ${v.wrong} 道错误${v.ungraded?` · ${v.ungraded} 道待自评`:''}</span></div><div class="result-track"><span style="width:${rate??0}%"></span></div><small>${v.correct} / ${graded} 道客观题正确</small></div>`}).join('')}</div><h2 class="dashboard-title">答题明细 <span class="muted">${r.details?.length||0} 题</span></h2>${r.details?.length?`<div class="result-detail-layout"><div class="result-detail-main"><div class="result-details">${details}</div></div><aside class="result-detail-sidebar">${resultQuestionNav(r)}</aside></div>`:'<p class="muted">该记录来自旧版本，没有保存逐题作答明细。</p>'}<button class="btn primary" data-action="exam-return">回到课程</button></section>`
}

function reviewView(){const attempts=Object.values(db.progress).reduce((n,p)=>n+p.attempts,0);return `${header('每一次练习，都算数。','复习进度保存在当前设备；你可以随时导出备份。')}<div class="strip" style="margin:0 0 27px"><div><b>${attempts}</b>累计核对次数</div><div><b>${Object.values(db.progress).filter(p=>C.isWrong(p)).length}</b>当前待复习错题</div><div><b>${db.history.length}</b>完成的考试</div></div><section class="sheet"><h2>最近考试</h2>${db.history.length?db.history.slice(0,20).map((r,i)=>`<div class="link-row"><div><strong>${esc(r.courseName)}</strong><small>${new Date(r.at).toLocaleString('zh-CN')}</small></div><span class="tag">${r.score} / ${r.max} 分</span><button class="btn quiet" data-result="${i}">查看明细</button></div>`).join(''):'<div class="empty">还没有考试记录，从一轮模拟开始。</div>'}<button class="btn" data-action="export">导出完整备份 ${I('download')}</button></section>`}
function materialsView(){return `<section class="sheet"><div class="section-heading"><h2>学习材料</h2><button class="btn soft" data-action="add-material">添加材料</button></div><p class="muted">保存课程页面或视频链接，在原站继续学习。App 可在内置学习窗口打开学习通。</p>${(course().materials||[]).map((m,i)=>`<div class="link-row"><div><strong>${esc(m.name)}</strong><small>${esc(new URL(m.url).hostname)}</small></div><button class="btn" data-material="${i}">打开 ${I('arrow')}</button></div>`).join('')}<div class="toolbar-end" style="margin-top:21px"><button class="btn" data-action="local-video">打开本机视频</button>${course().url?`<button class="btn primary" data-action="open-course">继续学习通课程</button>`:''}</div>${S.video?`<video id="local-player" controls playsinline src="${esc(S.video)}"></video><p class="muted">本机视频仅用于个人学习，不生成学习通任务完成记录。</p>`:''}<label class="muted" for="course-note" style="display:block;margin-top:24px">随手记</label><textarea class="input full material-note" id="course-note" placeholder="记录这节课的关键词、疑问或老师强调的内容…">${esc(course().note||'')}</textarea></section>`}
function connectView(){return `${header('让作业回到你的书桌。','读取本人可见的课程与作业，整理成可重复练习的题库。')}<div class="two-col"><section><div class="connect-card"><span class="tag">${window.STUDYFLOW_ANDROID?'ANDROID APP':'WEB + BROWSER HELPER'}</span><h3 style="margin-top:15px">${window.STUDYFLOW_ANDROID?'在 App 内打开学习通':'在学习通页面安装采集助手'}</h3><p>${window.STUDYFLOW_ANDROID?'登录后打开课程或已批阅作业，点窗口底部“采集本页”，再回到书桌导入。':'登录学习通网页后，助手可读取本页题目和可见课程链接。下载 JSON 后在此导入，不需要交出账号密码。'}</p><div class="toolbar-end"><button class="btn primary" data-action="open-chaoxing">打开学习通 ${I('arrow')}</button><a class="btn" href="learning-helper.user.js" download>下载采集助手</a></div></div><div class="connect-card"><h3>从平时作业，整理复习题</h3><p>1. 打开已批阅作业详情。<br>2. 采集题干、选项、标准答案、你的答案和解析。<br>3. 预览导入到对应课程，重复题按同一题组匹配更新。</p><button class="btn soft" data-action="import">导入 MD / CSV / JSON</button></div><div class="connect-card"><h3>已保存课程入口</h3>${db.courses.filter(c=>c.url).map(c=>`<div class="link-row"><strong>${esc(c.name)}</strong><button class="btn" data-open-link="${esc(c.url)}">打开</button></div>`).join('')||'<p>还没有课程链接。可在课程材料中添加，或通过页面采集导入。</p>'}</div></section><aside class="side-note"><div class="side-block"><h3>WHAT GETS SYNCED</h3>课程链接 · 本页已加载题目 · 页面明确显示的答案与解析</div><div class="side-block"><h3>当前验证状态</h3>解析与导入使用本地样本测试。真实登录、校方页面兼容性和视频进度回传需要你在设备上验证。</div><div class="side-block">本工具不改写播放进度、不模拟任务完成、不自动提交作业或考试。</div></aside></div>`}
function modalView(){const close=`<button class="btn quiet" data-action="close-modal">取消</button>`,groupDeletion=groupDeletionSummary(S.deleteGroupId);let body='';if(S.modal==='course')body=`<h2>为新知识，开一页。</h2><p class="muted">课程之间分别保存作业、进度和复习记录。</p><label for="course-name">课程名称</label><input class="input" id="course-name" placeholder="例如：医学统计学" maxlength="80"><div class="modal-actions">${close}<button class="btn primary" data-action="create-course">创建课程</button></div>`;if(S.modal==='delete-course')body=`<h2>删除「${esc(course().name)}」？</h2><p class="muted">将删除这门课的 ${qs().length} 道题、${(db.guide||[]).filter(g=>g.courseId===S.courseId).length} 张考点卡，以及课程材料、练习记录和模拟考试记录。删除结果会同步到已连接的账号。</p><div class="modal-actions">${close}<button class="btn danger" data-action="delete-course-confirm">确认删除</button></div>`;if(S.modal==='delete-group')body=groupDeletion?`<h2>删除作业「${esc(groupDeletion.name)}」？</h2><p class="muted">此分类有 ${groupDeletion.total} 道题。其中 ${groupDeletion.shared} 道也属于其他分类，会保留在课程题库；${groupDeletion.removed} 道只属于此分类，将从题库和错题记录中移除。已完成的模拟考试记录会保留。</p><div class="modal-actions">${close}<button class="btn danger" data-action="delete-group-confirm">删除作业</button></div>`:`<h2>这个分类已不存在。</h2><div class="modal-actions">${close}</div>`;if(S.modal==='rename')body=`<h2>课程名称</h2><input class="input full" id="course-name" value="${esc(course().name)}"><div class="modal-actions">${close}<button class="btn primary" data-action="rename-save">保存</button></div>`;if(S.modal==='import')body=importModal(close);if(S.modal==='material')body=`<h2>把材料放在一起。</h2><label for="material-name">名称</label><input class="input" id="material-name" placeholder="课程或视频名称"><label for="material-url">网页地址（https://…）</label><input class="input" id="material-url" type="url" placeholder="https://…"><label><input id="is-course-url" type="checkbox"> 设为这门课的学习通入口</label><div class="modal-actions">${close}<button class="btn primary" data-action="material-save">保存链接</button></div>`;if(S.modal==='answer')body=`<h2>修正这道题的答案</h2><p class="muted">仅更新本地题库。请以老师批阅或课程资料为准。</p><label for="answer-edit">${['text','blank'].includes(current().kind)?'参考答案':'选项字母，多选用逗号分隔，例如 A,C'}</label><textarea class="input full" id="answer-edit">${esc(current().key?.map(x=>typeof x==='number'?String.fromCharCode(65+x):x).join(',')||'')}</textarea><div class="modal-actions">${close}<button class="btn primary" data-action="answer-save">保存答案</button></div>`;if(S.modal==='sync')body=syncModal(close);return `<div class="modal-cover"><section class="modal" role="dialog" aria-modal="true">${body}</section></div>`}
function syncModal(close){if(!syncUser)return `<h2>手机与电脑，共用一份书桌。</h2><p class="muted">创建账号或登录后，课程、题库、练习记录与考试进度会同步。未登录时数据仍只保存在本机。</p><label for="sync-email">邮箱</label><input class="input full" id="sync-email" type="email" autocomplete="email" placeholder="name@example.com"><label for="sync-password">密码</label><input class="input full" id="sync-password" type="password" autocomplete="current-password" placeholder="至少 8 位"><div class="modal-actions">${close}<button class="btn" data-action="sync-signup">创建账号</button><button class="btn primary" data-action="sync-login">登录</button></div>`;if(syncStage==='choose'){const cloudEmpty=!syncCloud?.snapshot;return `<h2>选择首次同步方式</h2><p class="muted">账号：${esc(syncUser.email||'已登录')}。先比较本机和云端数据，再决定如何处理，不会自动覆盖。</p>${cloudEmpty?'<p class="sync-note">云端还没有数据。选择把本机书桌上传到云端即可开始。</p>':''}<div class="sync-options"><button class="btn full" data-action="sync-merge">合并两边数据</button><button class="btn full" data-action="sync-cloud">用云端覆盖本机</button><button class="btn full" data-action="sync-local">用本机覆盖云端</button></div><div class="modal-actions">${close}<button class="btn quiet" data-action="sync-logout">退出账号</button></div>`}return `<h2>数据同步</h2><p class="muted">${esc(syncStage==='conflict'?'检测到另一台设备已更新云端数据。为避免丢失，请重新比较并选择处理方式。':'已登录 '+(syncUser.email||''))}</p><div class="modal-actions">${close}<button class="btn" data-action="sync-compare">比较数据</button><button class="btn quiet" data-action="sync-logout">退出账号</button></div>`}
function syncSnapshot(source=db){
  const snapshot=structuredClone(source);
  const reviewItemFields=['id','courseId','groupId','groupName','kind','stem','options','key','analysis','originalNumber','rowNumber'];
  snapshot.history=(snapshot.history||[]).map(record=>({...record,details:(record.details||[]).map(detail=>({...detail,item:Object.fromEntries(reviewItemFields.filter(field=>detail.item?.[field]!==undefined).map(field=>[field,detail.item[field]]))}))}));
  return snapshot;
}
async function syncHash(value){const bytes=new TextEncoder().encode(JSON.stringify(syncSnapshot(value))),digest=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(digest)].map(v=>v.toString(16).padStart(2,'0')).join('')}
async function saveSyncMeta(snapshot=db){try{localStorage.setItem('studyflow-sync-meta',JSON.stringify({userId:syncUser.id,revision:syncRevision,hash:await syncHash(snapshot)}))}catch{}}
async function resumeLinkedSync(){
  let meta;
  try{meta=JSON.parse(localStorage.getItem('studyflow-sync-meta')||'null')}catch{}
  if(!meta||meta.userId!==syncUser?.id)return false;
  syncCloud=await StudySync.readCloud();
  if(!syncCloud.snapshot){syncStage='choose';syncStatus='云端数据不存在，请重新选择';return false}
  syncRevision=syncCloud.revision||0;
  const localHash=await syncHash(db);
  const localChanged=localHash!==meta.hash;
  if(localChanged)db=mergeSnapshots(db,syncCloud.snapshot);
  else if(syncRevision!==meta.revision)db=structuredClone(syncCloud.snapshot);
  const bundledChanged=addBundledCourseUpdates();
  const duplicateCount=deduplicateAllQuestions();
  if(localChanged||syncRevision!==meta.revision||bundledChanged||duplicateCount){
    await persist();
    if(localChanged||bundledChanged||duplicateCount){
      const result=await StudySync.writeCloud(syncSnapshot(),syncRevision);
      syncRevision=result.revision;
    }
  }
  syncEnabled=true;
  await saveSyncMeta();
  syncStatus='已同步';
  return true;
}
function applyCourseDeletions(snapshot){
  const restored=new Map((snapshot.courses||[]).map(c=>[c.id,c.restoredAt||0]));
  const deleted=new Set(Object.entries(snapshot.deletedCourses||{}).filter(([id,at])=>at>0&&(restored.get(id)||0)<=at).map(([id])=>id));
  if(!deleted.size)return snapshot;
  const questionIds=new Set(snapshot.questions.filter(q=>deleted.has(q.courseId)).map(q=>q.id));
  snapshot.courses=snapshot.courses.filter(c=>!deleted.has(c.id));
  snapshot.questions=snapshot.questions.filter(q=>!deleted.has(q.courseId));
  snapshot.guide=(snapshot.guide||[]).filter(g=>!deleted.has(g.courseId));
  snapshot.history=(snapshot.history||[]).filter(h=>!deleted.has(h.courseId));
  for(const id of questionIds)delete snapshot.progress?.[id];
  if(deleted.has(snapshot.activeExam?.courseId))snapshot.activeExam=null;
  if(deleted.has(snapshot.lastPractice?.courseId))snapshot.lastPractice=null;
  return snapshot;
}
function mergeSnapshots(local,remote){const merged=structuredClone(remote);const union=(a,b,key)=>[...new Map([...(a||[]),...(b||[])].map(v=>[key(v),v])).values()];merged.deletedCourses={...(remote.deletedCourses||{})};for(const [id,at] of Object.entries(local.deletedCourses||{}))merged.deletedCourses[id]=Math.max(merged.deletedCourses[id]||0,at);merged.courses=union(remote.courses,local.courses,v=>v.id).map(c=>{const restoredAt=Math.max(c.restoredAt||0,remote.courses.find(r=>r.id===c.id)?.restoredAt||0);return restoredAt?{...c,restoredAt}:c});merged.questions=union(remote.questions,local.questions,v=>v.id);merged.progress={...(remote.progress||{})};for(const [id,p] of Object.entries(local.progress||{})){const r=merged.progress[id];if(!r){merged.progress[id]=p;continue}const latest=(p.last||0)>=(r.last||0)?p:r;merged.progress[id]={...r,...latest,attempts:Math.max(r.attempts||0,p.attempts||0),correct:Math.max(r.correct||0,p.correct||0),wrong:Math.max(r.wrong||0,p.wrong||0)}}merged.history=union(remote.history,local.history,v=>`${v.courseId}:${v.at}`);merged.guide=union(remote.guide,local.guide,v=>(v.courseId||'')+':'+v.title);const a=local.activeExam,b=remote.activeExam;if(a&&b&&a.courseId===b.courseId&&JSON.stringify(a.items?.map(q=>q.id))===JSON.stringify(b.items?.map(q=>q.id))){merged.activeExam={...b,...a,index:Math.max(a.index||0,b.index||0),answers:{...b.answers,...a.answers}}}else merged.activeExam=(a?.started||0)>=(b?.started||0)?a:b;if(merged.activeExam&&merged.history.some(h=>h.courseId===merged.activeExam.courseId&&h.at>merged.activeExam.started))merged.activeExam=null;merged.lastPractice=local.lastPractice||remote.lastPractice;return applyCourseDeletions(merged)}
function scheduleCloudSave(){if(!syncEnabled||!syncUser)return;syncDirty=true;if(syncBusy)return;clearTimeout(syncTimer);syncTimer=setTimeout(async()=>{syncBusy=true;syncDirty=false;try{syncStatus='正在同步…';updateSyncButton();const snapshot=syncSnapshot();await StudySync.writeCloud(snapshot,syncRevision);syncRevision++;syncStatus='已同步';await saveSyncMeta(snapshot)}catch(e){syncStatus=e.status===409?'另一台设备有更新，请点此比较':'同步失败：'+e.message;if(e.status===409)syncStage='conflict'}finally{syncBusy=false;updateSyncButton();if(syncDirty)scheduleCloudSave()}},900)}
async function compareCloud(){syncCloud=await StudySync.readCloud();syncRevision=syncCloud.revision||0;syncStage='choose';S.modal='sync';render()}
async function applySync(mode){
  const remote=syncCloud?.snapshot;
  if(mode==='cloud'&&remote)db=structuredClone(remote);
  else if(mode==='merge'&&remote)db=mergeSnapshots(db,remote);
  const bundledChanged=addBundledCourseUpdates();
  const duplicateCount=deduplicateAllQuestions();
  await persist();
  if(!remote||mode!=='cloud'||bundledChanged||duplicateCount){
    const result=await StudySync.writeCloud(syncSnapshot(),syncRevision);
    syncRevision=result.revision;
  }else syncRevision=syncCloud.revision;
  syncEnabled=true;
  await saveSyncMeta();
  syncStatus='已同步';
  S.modal=null;
  active=db.activeExam||null;
  render();
  tell('首次同步已完成');
}
function selectedImportQuestions(data){
  const questions=data.questions||[];
  if(!data.chapters?.length)return questions;
  const selected=S.importChapters[data.importId]??data.chapters;
  const chapters=new Set(selected);
  return questions.filter(question=>chapters.has(question.originalChapter));
}
function importChapterPicker(data){
  if(data.backup||!data.chapters?.length)return '';
  const selected=S.importChapters[data.importId]??data.chapters;
  const chosen=new Set(selected),allSelected=selected.length===data.chapters.length;
  return `<fieldset class="import-chapters"><legend>选择导入章节</legend><label class="import-chapter-option import-chapter-all"><input type="checkbox" data-import-select-all="${esc(data.importId)}" ${allSelected?'checked':''}>全部章节（${data.chapters.length}）</label>${data.chapters.map(chapter=>`<label class="import-chapter-option"><input type="checkbox" data-import-id="${esc(data.importId)}" data-import-chapter="${esc(chapter)}" ${chosen.has(chapter)?'checked':''}>${esc(chapter)}</label>`).join('')}</fieldset>`;
}
function importPreviewStats(){
  const targetId=S.importTarget||$('#import-target')?.value||S.courseId;
  const seen=new Set(db.questions.filter(question=>question.courseId===targetId).map(C.fingerprint));
  let added=0,duplicates=0,total=0;
  for(const data of S.imports.filter(item=>!item.backup))for(const question of selectedImportQuestions(data)){
    total++;
    const key=C.fingerprint(question);
    if(seen.has(key))duplicates++;else{seen.add(key);added++}
  }
  return{added,duplicates,total,hasBackup:S.imports.some(item=>item.backup)};
}
function importModal(close){
  const stats=importPreviewStats(),rawTotal=S.imports.reduce((n,item)=>n+(item.questions?.length||0),0);
  const hasImportable=stats.total>0||S.imports.some(item=>item.backup||item.links?.length);
  return `<h2>先整理，再放入书架。</h2><p class="muted">支持 CSV、JSON 备份/题目、Markdown。${S.imports.length?`已选 ${S.imports.length} 份资料 · ${stats.total} 道题目将导入${rawTotal>stats.total?`（另有 ${rawTotal-stats.total} 道未选章节题目）`:''}。`:'可一次拖入多个文件。'}</p>${S.imports.length?`<p class="import-dedupe-summary">${stats.hasBackup?'备份将按题目 ID 合并。':''}预计新增 ${stats.added} 道唯一题，合并 ${stats.duplicates} 道重复题。同一题可归入多个章节分类，但只保存一份。</p>`:''}<button class="import-dropzone" type="button" data-action="import-picker" aria-label="选择或拖入题库文件"><span class="import-drop-icon">${I('download')}</span><strong>拖拽文件到这里</strong><small>或点击选择文件 · CSV / JSON / MD</small></button><input type="file" class="sr-only" id="imports-modal" accept=".csv,.json,.md,.markdown" multiple>${S.importErrors.map(error=>`<p class="warning">${esc(error)}</p>`).join('')}${S.imports.length?`<label for="import-target">导入到课程</label><select id="import-target" class="input">${db.courses.map(item=>`<option value="${esc(item.id)}" ${item.id===(S.importTarget||S.courseId)?'selected':''}>${esc(item.name)}</option>`).join('')}<option value="new">＋ 新建课程</option></select><label for="import-new-name">新课程名称（选择新建时填写）</label><input id="import-new-name" class="input" placeholder="${esc(S.imports.find(item=>item.courseName)?.courseName||'请输入课程名称')}">${S.imports.map(item=>`<div class="preview-row">${esc(item.name)}<small>${selectedImportQuestions(item).length} / ${item.questions?.length||0} 题已选 · ${selectedImportQuestions(item).filter(question=>question.key?.length).length} 道带答案 · ${item.links?.length||0} 个课程入口</small>${importChapterPicker(item)}${(item.warnings||[]).slice(0,5).map(warning=>`<small>${esc(warning)}</small>`).join('')}${item.backup?.format==='studyflow-course-v1'?'<small>课程题库包：按题目 ID 合并，不覆盖已有课程进度。</small>':item.backup?'<small>完整备份：将恢复课程、题组和进度，不重复追加题目。</small>':''}</div>`).join('')}`:''}<div class="modal-actions">${close}${S.imports.length?`<button class="btn primary" data-action="commit-import" ${hasImportable?'':'disabled'}>确认导入</button>`:''}</div>`;
}
async function prepareImport(files){
  if(!files?.length)return;
  S.importErrors=[];
  for(const file of files){
    try{
      const ext=file.name.toLowerCase();
      if(!/\.(csv|json|md|markdown)$/.test(ext))throw Error('文件格式不支持，请选择 CSV、JSON 或 Markdown 文件');
      const bytes=await file.arrayBuffer();let text;
      try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('gb18030').decode(bytes)}
      if(ext.endsWith('.json')){
        const obj=JSON.parse(text.replace(/^\uFEFF/,''));
        if(obj.format==='studyflow-backup-v1'){
          if(!Array.isArray(obj.courses)||!Array.isArray(obj.questions)||!obj.courses.every(item=>item.id&&item.name)||!obj.questions.every(question=>question.id&&question.courseId&&question.stem&&Array.isArray(question.options)&&C.labels[question.kind]))throw Error('备份数据结构无效');
          S.imports.push({name:file.name,questions:obj.questions,backup:obj,warnings:[]});
        }else if(obj.format==='studyflow-course-v1'){
          if(!Array.isArray(obj.courses)||!Array.isArray(obj.questions)||!obj.courses.every(item=>item.id&&item.name)||!obj.questions.every(question=>question.id&&question.courseId&&question.stem&&Array.isArray(question.options)&&C.labels[question.kind]))throw Error('课程题库包数据结构无效');
          S.imports.push({name:obj.title||file.name,questions:obj.questions,backup:obj,warnings:obj.warnings||[]});
        }else if(obj.questions?.length)S.imports.push(C.fromJSON(text,file.name));
        else if(obj.courses?.length)S.imports.push({name:obj.title||file.name,questions:[],links:obj.courses.filter(item=>item.name&&C.safeUrl(item.url)),warnings:obj.warnings||[]});
        else throw Error('JSON 没有题目或课程链接');
      }else if(/\.(md|markdown)$/i.test(ext)){
        const data=C.fromMarkdown(text,file.name);data.importId=C.uid();S.imports.push(data);
      }else S.imports.push(C.fromCSV(text,file.name));
    }catch(error){S.importErrors.push(`${file.name}：${error.message}`)}
  }
  S.modal='import';render();
}
async function commitImport(){
  let cid=$('#import-target').value;
  const newName=$('#import-new-name').value.trim();
  if(cid==='new'){
    if(!newName){tell('请填写新课程名称');return}
    cid=C.uid();db.courses.push({id:cid,name:newName,materials:[],note:''});
  }
  let added=0,updated=0,merged=0,deduped=deduplicateCourseQuestions(cid);
  const touchedCourses=new Set([cid]);
  for(const data of S.imports){
    if(data.backup?.format==='studyflow-course-v1'){
      for(const importedCourse of data.backup.courses){
        let existing=db.courses.find(item=>item.id===importedCourse.id);
        if(!existing){existing={...importedCourse,materials:importedCourse.materials||[],includedGroups:{}};db.courses.push(existing)}
        else{existing.name=importedCourse.name;existing.note=importedCourse.note||existing.note;existing.materials??=[]}
        touchedCourses.add(importedCourse.id);
      }
      const knownIds=new Set(db.questions.map(q=>q.id));
      for(const question of data.backup.questions){if(knownIds.has(question.id))continue;db.questions.push(question);knownIds.add(question.id);added++;}
      db.guide??=[];
      const cardIds=new Set(db.guide.map(card=>`${card.courseId||''}:${card.title}`));
      for(const card of data.backup.guide||[]){const key=`${card.courseId||''}:${card.title}`;if(!cardIds.has(key)){db.guide.push(card);cardIds.add(key)}}
      continue;
    }
    if(data.backup){
      for(const importedCourse of data.backup.courses){
        const index=db.courses.findIndex(item=>item.id===importedCourse.id);
        const safe={...importedCourse,url:C.safeUrl(importedCourse.url),materials:(importedCourse.materials||[]).filter(item=>C.safeUrl(item.url)).map(item=>({...item,url:C.safeUrl(item.url)}))};
        if(index>=0)db.courses[index]=safe;else db.courses.push(safe);
        touchedCourses.add(importedCourse.id);
      }
      for(const question of data.backup.questions){
        const index=db.questions.findIndex(item=>item.id===question.id);
        if(index>=0){db.questions[index]=question;updated++}else{db.questions.push(question);added++}
        touchedCourses.add(question.courseId);
      }
      Object.assign(db.progress,data.backup.progress||{});
      continue;
    }
    const target=db.courses.find(item=>item.id===cid);
    if(data.courseUrl)target.url=data.courseUrl;
    for(const link of data.links||[]){const exists=db.courses.find(item=>item.url===link.url);if(!exists)db.courses.push({id:C.uid(),name:link.name,url:link.url,materials:[],note:''})}
    const groupIds=new Map(),seenInFile=new Map();
    for(const imported of selectedImportQuestions(data)){
      const groupName=imported.originalChapter||data.name;
      let groupId=groupIds.get(groupName);
      if(!groupId){
        const priorGroup=db.questions.flatMap(question=>C.questionGroups(question).map(ref=>({question,ref}))).find(item=>item.question.courseId===cid&&item.ref.name===groupName);
        groupId=priorGroup?.ref.id||C.uid();groupIds.set(groupName,groupId);
      }
      const fingerprint=C.fingerprint(imported),alreadySeen=seenInFile.get(fingerprint);
      if(alreadySeen){C.addQuestionGroup(alreadySeen,{id:groupId,name:groupName});merged++;continue}
      const existing=db.questions.find(question=>question.courseId===cid&&C.fingerprint(question)===fingerprint);
      if(existing){
        C.addQuestionGroup(existing,{id:groupId,name:groupName});
        if(imported.key?.length)existing.key=imported.key;
        if(imported.analysis)existing.analysis=imported.analysis;
        if(imported.answerSource)existing.answerSource=imported.answerSource;
        seenInFile.set(fingerprint,existing);updated++;merged++;
        continue;
      }
      const question={...imported,id:C.uid(),courseId:cid,groupId,groupName,groupRefs:[{id:groupId,name:groupName}]};
      db.questions.push(question);seenInFile.set(fingerprint,question);added++;
    }
  }
  for(const courseId of touchedCourses)deduped+=deduplicateCourseQuestions(courseId);
  for(const data of S.imports){
    for(const importedCourse of data.backup?.courses||[]){
      const restored=db.courses.find(item=>item.id===importedCourse.id);
      if(restored&&db.deletedCourses?.[restored.id])restored.restoredAt=Math.max(Date.now(),db.deletedCourses[restored.id]+1);
    }
  }
  await persist();S.modal=null;S.courseId=cid;S.page='course';S.tab='groups';S.groupId='all';S.imports=[];S.importChapters={};render();
  tell(`新增 ${added} 道唯一题，匹配 ${updated} 道，合并重复 ${merged} 道${deduped?`，清理旧重复 ${deduped} 道`:''}`);
}
function startPractice(gid='all',includedOnly=true){S.groupId=gid;S.practiceIncludedOnly=includedOnly;S.onlyWrong=false;S.kind='all';S.index=0;S.tab='practice';S.page='course';render()}
function openLearning(url){url=C.safeUrl(url);if(!url){tell('无效网址');return}if(window.STUDYFLOW_ANDROID){location.href='studyflow://open?url='+encodeURIComponent(url)}else window.open(url,'_blank','noopener,noreferrer')}
async function exportBackup(){await persist();const text=JSON.stringify({...db,format:'studyflow-backup-v1',activeExam:null,exportedAt:new Date().toISOString()},null,2);if(window.STUDYFLOW_ANDROID){location.href='studyflow://export?data='+encodeURIComponent(text);return}const u=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');a.href=u;a.download='书桌-课程备份.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),2000)}
function advanceExam(){if(active.index<active.items.length-1){active.index++;db.activeExam=active;persist();render();return}const details=active.items.map(item=>({item:structuredClone(item),answer:structuredClone(active.answers[item.id]||[]),result:C.matches(item,active.answers[item.id]||[])}));active.items.forEach(item=>{const result=C.matches(item,active.answers[item.id]||[]);if(typeof result==='boolean')db.progress[item.id]=C.recordAttempt(db.progress[item.id],result)});const summary={...C.grade(active.items,active.answers,active.points),details,points:active.points,courseId:active.courseId,courseName:active.courseName,at:Date.now()};db.history.unshift(summary);S.result=summary;S.resultWrongOnly=false;S.resultNavOpen=false;S.resultSelectedIndex=Math.max(0,details.findIndex(d=>d.result===false));S.courseId=active.courseId;S.page='result';active=null;db.activeExam=null;persist();render()}
root.addEventListener('click',async event=>{const b=event.target.closest('button');if(!b)return;try{
 if(b.dataset.nav){S.page=b.dataset.nav;if(S.page==='course'&&!S.courseId)S.courseId=db.courses[0]?.id||'';render();return}
 if(b.dataset.course){S.courseId=b.dataset.course;S.page='course';S.tab='groups';S.groupId='all';S.video=null;render();return}
 if(b.dataset.tab){S.tab=b.dataset.tab;S.page='course';if(S.tab==='practice')S.index=0;S.video=null;render();return}
 if(b.dataset.deleteGroup){S.deleteGroupId=b.dataset.deleteGroup;S.modal='delete-group';render();return}
 if(b.dataset.group){startPractice(b.dataset.group,false);return}
 if(b.dataset.jump!==undefined){S.index=Number(b.dataset.jump);render();return}
 if(b.dataset.practiceMode){S.practiceMode=b.dataset.practiceMode;render();return}
 if(b.dataset.choice!==undefined){if(S.practiceMode==='recite')return;const q=current(),v=Number(b.dataset.choice),old=S.selections[q.id]||[];S.selections[q.id]=q.kind==='multi'?(old.includes(v)?old.filter(x=>x!==v):[...old,v]):[v];delete S.checked[q.id];render();return}
 if(b.dataset.examChoice!==undefined){const q=active.items[active.index],v=+b.dataset.examChoice,old=active.answers[q.id]||[];active.answers[q.id]=q.kind==='multi'?(old.includes(v)?old.filter(x=>x!==v):[...old,v]):[v];db.activeExam=active;await persist();render();return}
 if(b.dataset.examJump!==undefined){active.index=Number(b.dataset.examJump);db.activeExam=active;await persist();render();return}
 if(b.dataset.resultJump!==undefined){jumpToResultQuestion(Number(b.dataset.resultJump));return}
 if(b.dataset.result!==undefined){S.result=db.history[Number(b.dataset.result)];S.resultWrongOnly=false;S.resultNavOpen=false;S.resultSelectedIndex=Math.max(0,(S.result?.details||[]).findIndex(d=>d.result===false));S.page='result';render();return}
 if(b.dataset.openLink){openLearning(b.dataset.openLink);return}
 if(b.dataset.material!==undefined){openLearning(course().materials[+b.dataset.material].url);return}
 switch(b.dataset.action){
 case 'result-nav-toggle':S.resultNavOpen=!S.resultNavOpen;applyResultNavigator();break;
 case 'result-wrong-toggle':S.resultWrongOnly=!S.resultWrongOnly;applyResultNavigator();break;
 case 'result-prev-wrong':moveToWrongQuestion(-1);break;
 case 'result-next-wrong':moveToWrongQuestion(1);break;
 case 'sync-open':S.modal='sync';syncStage=syncUser?'status':'account';render();break;
 case 'sync-login':case 'sync-signup':{const email=$('#sync-email')?.value.trim(),password=$('#sync-password')?.value;if(!email||!password){tell('请输入邮箱和密码');break}try{syncUser=b.dataset.action==='sync-signup'?await StudySync.signup(email,password):await StudySync.login(email,password);if(!await StudySync.getUser()){syncUser=null;tell('账号已创建。请打开确认邮件中的链接完成确认，再回到此处登录；如果刚确认过，请刷新页面后登录');break}await compareCloud()}catch(e){tell(e.message||'账号操作失败')}break}
 case 'sync-logout':await StudySync.logout();syncUser=null;syncEnabled=false;syncRevision=0;syncStatus='';S.modal=null;render();break;
 case 'sync-compare':try{await compareCloud()}catch(e){tell(e.message||'读取云端数据失败')}break;
 case 'sync-merge':try{await applySync('merge')}catch(e){tell(e.message||'合并失败')}break;
 case 'sync-cloud':if(!syncCloud?.snapshot){tell('云端为空，请选择合并或用本机覆盖云端');break}if(confirm('这会用云端数据替换本机数据，确定继续吗？'))try{await applySync('cloud')}catch(e){tell(e.message||'读取云端数据失败')}break;
 case 'sync-local':if(syncCloud?.snapshot&&!confirm('这会用本机数据覆盖云端数据，确定继续吗？'))break;try{await applySync('local')}catch(e){tell(e.message||'上传云端失败')}break;
 case 'new-course':S.modal='course';render();break;
 case 'close-modal':S.modal=null;S.deleteGroupId='';render();break;
 case 'create-course':{const name=$('#course-name').value.trim();if(!name){tell('请填写课程名称');break}const c={id:C.uid(),name,materials:[],note:''};db.courses.push(c);await persist();S.courseId=c.id;S.page='course';S.tab='groups';S.modal=null;render();break}
 case 'delete-course':S.modal='delete-course';render();break;
 case 'delete-group-confirm':{
   const groupId=S.deleteGroupId,summary=groupDeletionSummary(groupId);
   if(!summary||!course())break;
   const result=C.removeQuestionGroup(db.questions,db.progress,S.courseId,groupId);
   db.questions=result.questions;
   delete course().includedGroups?.[groupId];
   for(const id of result.removedIds){delete S.selections[id];delete S.written[id];delete S.checked[id]}
   S.wrongIds=S.wrongIds.filter(id=>db.questions.some(question=>question.id===id));
   if(db.lastPractice?.courseId===S.courseId&&db.lastPractice.groupId===groupId)db.lastPractice={...db.lastPractice,groupId:'all',index:0};
   await persist();
   S.groupId=S.groupId===groupId?'all':S.groupId;S.index=0;S.tab='groups';S.page='course';S.modal=null;S.deleteGroupId='';S.onlyWrong=false;render();
   tell(`已删除分类「${summary.name}」，移除 ${result.removedIds.length} 道独有题，保留 ${result.retained} 道共用题`);break;
 }
 case 'delete-course-confirm':{
   if(!course())break;
   db.deletedCourses??={};
   db.deletedCourses[S.courseId]=Math.max(Date.now(),(course().restoredAt||0)+1);
   applyCourseDeletions(db);
   await persist();
   S.courseId='';S.page='course';S.tab='groups';S.groupId='all';S.index=0;S.modal=null;S.result=null;
   render();tell('课程已删除');break;
 }
 case 'rename':S.modal='rename';render();break;
 case 'rename-save':{const name=$('#course-name').value.trim();if(!name){tell('名称不能为空');break}course().name=name;await persist();S.modal=null;render();break}
 case 'import':S.imports=[];S.importErrors=[];S.importChapters={};S.importTarget=S.courseId;S.modal='import';render();break;
 case 'import-picker':$('#imports-modal')?.click();break;
 case 'commit-import':await commitImport();break;
 case 'export':await exportBackup();break;
 case 'continue':{S.courseId=db.lastPractice?.courseId||db.courses[0]?.id||'';if(!S.courseId){tell('先创建一门课');break}startPractice(db.lastPractice?.groupId||'all',db.lastPractice?.includedOnly!==false);S.index=Math.min(db.lastPractice?.index||0,Math.max(0,pool().length-1));render();break}
 case 'practice-all':startPractice('all',false);break;
 case 'practice-all-included':startPractice('all',true);break;
 case 'wrong-toggle':S.onlyWrong=!S.onlyWrong;S.wrongIds=S.onlyWrong?qs().filter(q=>C.isWrong(db.progress[q.id])).map(q=>q.id):[];S.index=0;render();break;
 case 'prev':S.index=Math.max(0,S.index-1);db.lastPractice={courseId:S.courseId,groupId:S.groupId,index:S.index,includedOnly:S.practiceIncludedOnly};persist();render();break;
 case 'next':S.index=Math.min(pool().length-1,S.index+1);db.lastPractice={courseId:S.courseId,groupId:S.groupId,index:S.index,includedOnly:S.practiceIncludedOnly};persist();render();break;
 case 'check':{if(S.practiceMode==='recite')break;const q=current(),chosen=S.selections[q.id]||[];if(!['text','blank'].includes(q.kind)&&!chosen.length){tell('先选一个答案，再核对');break}if(['text','blank'].includes(q.kind)&&!S.written[q.id]?.trim()){tell('先写下你的回答');break}const result=C.matches(q,chosen);if(!S.checked[q.id])db.progress[q.id]=C.recordAttempt(db.progress[q.id],result);S.checked[q.id]=true;db.lastPractice={courseId:S.courseId,groupId:S.groupId,index:S.index,includedOnly:S.practiceIncludedOnly};await persist();render();break}
 case 'edit-answer':S.modal='answer';render();break;
 case 'answer-save':{const q=current(),raw=$('#answer-edit').value.trim(),key=C.answer(raw,q.kind,q.options);if(raw&&!key){tell('请输入有效答案，例如 A,C');break}q.key=key;q.answerSource='本地手动修正';delete S.checked[q.id];await persist();S.modal=null;render();break}
 case 'start-exam':{const counts={},points={};document.querySelectorAll('.exam-count').forEach(input=>{counts[input.dataset.kind]=input.closest('.exam-row').querySelector('.type-toggle').checked?Number(input.value):0});document.querySelectorAll('.exam-point').forEach(input=>{const n=Number(input.value);if(!Number.isFinite(n)||n<0){throw Error(`${C.labels[input.dataset.point]}分值须为不小于 0 的数字`)}points[input.dataset.point]=n});const kindOrder={single:0,multi:1,judge:2,blank:3,text:4};const items=C.paper(selectedCourseQuestions(),counts).sort((a,b)=>(kindOrder[a.kind]??99)-(kindOrder[b.kind]??99));course().examCounts=counts;course().examPoints=points;active={courseId:S.courseId,courseName:course().name,items:structuredClone(items),answers:{},points,index:0,started:Date.now()};db.activeExam=active;await persist();render();break}
 case 'exam-next':advanceExam();break;
 case 'exam-prev':active.index=Math.max(0,active.index-1);db.activeExam=active;await persist();render();break;
 case 'exam-exit':if(confirm('退出本次模拟考试？已作答内容会保留，之后可以继续。')){S.courseId=active.courseId;S.page='course';S.tab='exam';db.activeExam=active;await persist();active=null;render()}break;
 case 'resume-exam':active=db.activeExam;S.courseId=active.courseId;await persist();render();break;
 case 'exam-return':S.page='course';S.tab='groups';render();break;
 case 'print':{document.querySelectorAll('.guide-entry').forEach(d=>d.open=true);window.print();break}
 case 'connect-course':S.page='connect';render();break;
 case 'open-chaoxing':openLearning('https://i.chaoxing.com/');break;
 case 'open-course':openLearning(course().url);break;
 case 'add-material':S.modal='material';render();break;
 case 'material-save':{const name=$('#material-name').value.trim(),url=C.safeUrl($('#material-url').value.trim());if(!name||!url){tell('请填写名称与有效的 http(s) 地址');break}course().materials??=[];course().materials.push({name,url});if($('#is-course-url').checked)course().url=url;await persist();S.modal=null;render();break}
 case 'local-video':$('#video-file').click();break;
 }
 }catch(e){tell(e.message||'操作失败，请检查输入')}});
root.addEventListener('change',async e=>{if(e.target.dataset.includeGroup!==undefined){course().includedGroups??={};course().includedGroups[e.target.dataset.includeGroup]=e.target.checked;await persist();render();return}if(e.target.dataset.importSelectAll!==undefined){const item=S.imports.find(data=>data.importId===e.target.dataset.importSelectAll);if(item)S.importChapters[item.importId]=e.target.checked?[...item.chapters]:[];render();return}if(e.target.dataset.importChapter!==undefined){const importId=e.target.dataset.importId,item=S.imports.find(data=>data.importId===importId);if(item){const selected=new Set(S.importChapters[importId]??item.chapters);if(e.target.checked)selected.add(e.target.dataset.importChapter);else selected.delete(e.target.dataset.importChapter);S.importChapters[importId]=[...selected]}render();return}if(e.target.id==='imports'||e.target.id==='imports-modal'){await prepareImport([...e.target.files]);return}if(e.target.id==='import-target'){S.importTarget=e.target.value;render();return}if(e.target.id==='group-select'){S.groupId=e.target.value;S.index=0;render()}if(e.target.id==='kind-select'){S.kind=e.target.value;S.index=0;render()}if(e.target.id==='video-file'&&e.target.files[0]){if(S.video)URL.revokeObjectURL(S.video);S.video=URL.createObjectURL(e.target.files[0]);render()}});
root.addEventListener('dragover',e=>{if(!e.target.closest('.import-dropzone'))return;e.preventDefault();e.dataTransfer.dropEffect='copy';e.target.closest('.import-dropzone').classList.add('is-dragging')});
root.addEventListener('dragleave',e=>{const zone=e.target.closest('.import-dropzone');if(zone&&!zone.contains(e.relatedTarget))zone.classList.remove('is-dragging')});
root.addEventListener('drop',e=>{const zone=e.target.closest('.import-dropzone');if(!zone)return;e.preventDefault();zone.classList.remove('is-dragging');void prepareImport([...e.dataTransfer.files])});
root.addEventListener('dragend',()=>root.querySelector('.import-dropzone')?.classList.remove('is-dragging'));
root.addEventListener('input',e=>{if(e.target.id==='written'){if(active){const q=active.items[active.index];active.answers[q.id]=e.target.value;db.activeExam=active;persist()}else{const q=current();S.written[q.id]=e.target.value;delete S.checked[q.id]}}if(e.target.matches('.exam-count')){e.target.value=Math.max(0,Math.min(Number(e.target.max),Math.floor(Number(e.target.value)||0)));saveExamSetup()}if(e.target.matches('.exam-point')){e.target.value=Math.max(0,Number(e.target.value)||0);saveExamSetup()}if(e.target.id==='course-note'){course().note=e.target.value;persist()}});
root.addEventListener('change',e=>{if(e.target.matches('.type-toggle'))saveExamSetup()});
function saveExamSetup(){if(!course())return;const counts={},points={};root.querySelectorAll('.exam-count').forEach(input=>{counts[input.dataset.kind]=input.closest('.exam-row').querySelector('.type-toggle').checked?Number(input.value):0});root.querySelectorAll('.exam-point').forEach(input=>{points[input.dataset.point]=Math.max(0,Number(input.value)||0)});course().examCounts=counts;course().examPoints=points;void persist()}
window.receiveStudyCapture=async payload=>{const text=typeof payload==='string'?payload:JSON.stringify(payload);await prepareImport([new File([text],'学习通采集.json',{type:'application/json'})]);};
async function addBundledCourseUpdates(){
  db.guide??=[];
  const before=db.courses.length+db.questions.length+db.guide.length;
  applyCourseDeletions(db);
  const publicIds=['big-data-security','big-data-processing','big-data-visualization','precision-medicine','mao-gao','sports-introduction','motor-learning-control','sports-nutrition'];
  const known=new Set(db.questions.map(q=>q.id));
  const guideKeys=new Set(db.guide.map(g=>(g.courseId||'')+':'+g.title));
  for(const courseId of publicIds){
    const deletedAt=db.deletedCourses?.[courseId]||0;
    const existing=db.courses.find(c=>c.id===courseId);
    if(deletedAt&&(!existing||(existing.restoredAt||0)<=deletedAt))continue;
    let bundle=(window.STUDY_COURSE_UPDATES||{})[courseId];
    if(!bundle){try{const response=await fetch('./'+courseId+'.json');if(!response.ok)continue;bundle=await response.json()}catch{continue}}
    const incoming=bundle.courses?.[0];if(!existing&&incoming)db.courses.push({...incoming,materials:incoming.materials||[]});
    for(const q of bundle.questions||[]){if(!known.has(q.id)){db.questions.push(q);known.add(q.id)}}
    for(const card of bundle.guide||[]){const key=(card.courseId||'')+':'+card.title;if(!guideKeys.has(key)){db.guide.push(card);guideKeys.add(key)}}
  }
  return before!==db.courses.length+db.questions.length+db.guide.length;
}  async function init(){let authCallbackResult=null,authCallbackError='';if(window.StudySync){try{authCallbackResult=await StudySync.handleAuthCallback()}catch(e){authCallbackError=e.message||'邮箱确认失败'}}handle=await openStore();db=await readStore();if(!db){try{db=JSON.parse(localStorage.getItem('studyflow-v1')||'null')}catch{}}if(!db?.courses||!Array.isArray(db.questions)){db=structuredClone(window.STUDY_SEED);db.progress={};db.history=[];db.activeExam=null;}db.progress??={};db.history??=[];db.guide??=window.STUDY_GUIDE||[];await addBundledCourseUpdates();db.courses.forEach(c=>{c.materials??=[];c.note??=''});db.courses.forEach(c=>c.includedGroups??={});const removedDuplicates=deduplicateAllQuestions();if(db.activeExam?.items?.length){active=db.activeExam;S.courseId=active.courseId}render();await persist();if(removedDuplicates)tell(`已自动合并 ${removedDuplicates} 道完全重复题，原分类与最近练习进度已保留`);if(window.StudySync){try{syncUser=await StudySync.getUser();if(syncUser){try{if(!await resumeLinkedSync())syncStatus='已登录，请选择同步方式';if(authCallbackResult){syncStage='choose';await compareCloud()}}catch(e){syncStatus=e.status===409?'另一台设备有更新，请点此比较':'同步不可用：'+e.message}}}catch{syncStatus='云同步尚未配置'}render()}if(authCallbackError)tell(`账号确认未完成：${authCallbackError}。请重新打开邮件中的确认链接，或复制错误信息反馈。`);if('serviceWorker'in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('./sw.js').catch(()=>{});}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e});
init().catch(e=>{root.innerHTML='<main class="sheet"><h1>无法打开本地存储</h1><p>请启用浏览器存储，或换用普通浏览窗口。</p></main>';console.error(e)});
