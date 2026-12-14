'use strict';

const basePracticeView = practiceView;
const baseFeedback = feedback;

practiceView = function () {
  const html = basePracticeView();
  const q = current();
  if (!q) return html;

  const position = S.index + 1;
  const sourceNumber = q.originalNumber || q.rowNumber;
  let updated = html.replace(
    `第 ${sourceNumber} 题`,
    `当前筛选第 ${position} 题`
  ).replace(
    ` · 原文件第 ${q.rowNumber} 行`,
    ` · 原题号 ${sourceNumber} · 原文件第 ${q.rowNumber} 行`
  );

  pool().forEach((item, index) => {
    const progress = db.progress[item.id] || {};
    const oldState = index === S.index ? 'current' : progress.attempts ? 'done' : '';
    const newState = index === S.index ? 'current' : C.isWrong(progress) ? 'wrong' : progress.attempts ? 'done' : '';
    const token = new RegExp(`(data-jump="${index}" class=")[^"]*(")`);
    updated = updated.replace(token, `$1${newState}$2`);

    const label = C.isWrong(progress) ? '错题' : progress.attempts ? '已练习' : '未练习';
    updated = updated.replace(`aria-label="跳转第${index + 1}题"`, `aria-label="第${index + 1}题，${label}"`);
  });

  return updated;
};

feedback = function (q) {
  const html = baseFeedback(q);
  if (!q.key?.length || ['text', 'blank'].includes(q.kind) || C.matches(q, S.selections[q.id] || []) !== false || !C.isWrong(db.progress[q.id])) return html;
  return html.replace('</div>', '<br><small class="wrong-status">已自动加入错题复习</small></div>');
};

root.addEventListener('change', event => {
  if (!['group-select', 'kind-select'].includes(event.target.id)) return;
  queueMicrotask(() => {
    if (S.page !== 'course' || S.tab !== 'practice') return;
    S.index = Math.min(S.index, Math.max(0, pool().length - 1));
    render();
    document.querySelector('.filter')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
});
