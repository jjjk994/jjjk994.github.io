(() => {
  'use strict';
  const repository = 'jjjk994/jjjk994.github.io';
  const issueBase = '/repos/' + repository + '/issues/';
  const threadsPerPage = 5;
  const repliesPerPage = 10;

  async function get(path, params) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch('https://api.github.com' + path + '?' + new URLSearchParams(params), {
        credentials:'omit', referrerPolicy:'no-referrer', signal:controller.signal,
        headers:{Accept:'application/vnd.github+json'}
      });
      if (!response.ok) throw new Error(String(response.status));
      return await response.json();
    } finally { clearTimeout(timer); }
  }

  function problem(error, label) {
    return (['403','429'].includes(error.message) ? 'GitHub 暂时限制了请求。' : label + '加载失败。') +
      '请稍后重试，或前往 GitHub 查看。';
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // Render GitHub text literally. All links are built here from validated issue numbers.
  function byline(entry, issueNumber) {
    const row = element('div', 'discussion-byline');
    row.append(element('strong', '', entry.user?.login || '已注销用户'));
    const date = new Date(entry.created_at);
    if (Number.isFinite(date.getTime())) {
      const time = element('time', '', date.toLocaleDateString('zh-CN'));
      time.dateTime = date.toISOString();
      row.append(time);
    }
    if (issueNumber) {
      const link = element('a', '', entry.locked ? '查看原文 ↗' : '回复 ↗');
      link.href = 'https://github.com/' + repository + '/issues/' + issueNumber;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      row.append(link);
    }
    return row;
  }

  function addReplies(container, issue) {
    const replies = element('div', 'discussion-replies');
    const list = element('div');
    const status = element('p');
    status.setAttribute('role', 'status');
    const button = element('button', '', '加载更多回复');
    button.type = 'button';
    button.dataset.moreReplies = '';
    replies.append(list, status, button);
    container.append(replies);
    let page = 1;
    async function load() {
      if (button.disabled) return;
      button.disabled = true;
      button.hidden = page === 1;
      status.textContent = '正在加载回复…';
      try {
        const comments = await get(issueBase + issue.number + '/comments', {per_page:repliesPerPage, page});
        if (!Array.isArray(comments)) throw new Error();
        const rows = document.createDocumentFragment();
        for (const comment of comments) {
          const row = element('div', 'discussion-reply');
          row.append(byline(comment), element('p', 'discussion-body', comment.body || '（没有正文）'));
          rows.append(row);
        }
        list.append(rows);
        page++;
        status.textContent = '';
        button.textContent = '加载更多回复';
        button.hidden = comments.length < repliesPerPage || list.childElementCount >= issue.comments;
      } catch (error) {
        status.textContent = problem(error, '回复');
        button.textContent = '重试加载回复';
        button.hidden = false;
      } finally { button.disabled = false; }
    }
    button.addEventListener('click', load);
    return load;
  }

  function init(section) {
    const {thread, lead} = section.dataset;
    const guestbook = thread === '[留言板]';
    const button = section.querySelector('[data-load-discussion]');
    const more = section.querySelector('[data-more-issues]');
    const status = section.querySelector('[data-discussion-status]');
    const list = section.querySelector('[data-discussion-list]');
    let nextPage = 1;
    const seen = new Set();

    // GitHub search can match parts of a title. Check the full prefix before
    // displaying a result so that e.g. note-1 never includes note-10.
    function relevant(issue) {
      if (issue?.pull_request || !Number.isSafeInteger(issue?.number) || issue.number < 1 ||
          typeof issue.title !== 'string') return false;
      return guestbook ? issue.title.startsWith(thread) :
        issue.title === thread || issue.title.startsWith(thread + ' · ');
    }

    async function load(page) {
      if (button.disabled) return;
      button.disabled = more.disabled = true;
      status.textContent = '正在从 GitHub 加载留言…';
      try {
        const data = await get('/search/issues', {
          q:'repo:' + repository + ' is:issue in:title "' + thread + '"',
          sort:'created', order:'desc', per_page:threadsPerPage, page
        });
        if (!Array.isArray(data?.items)) throw new Error();
        if (page === 1) {
          list.replaceChildren();
          seen.clear();
        }
        const replies = [];
        for (const issue of data.items.filter(relevant)) {
          if (seen.has(issue.number)) continue;
          seen.add(issue.number);
          const row = element('article', 'discussion-thread');
          row.append(byline(issue, issue.number));
          const subject = issue.title.slice(thread.length).replace(/^\s*·?\s*/, '');
          if (guestbook && subject) row.append(element('h2', 'discussion-subject', subject));
          let body = typeof issue.body === 'string' ? issue.body.replace(/\r\n?/g, '\n') : '';
          if (lead && body.startsWith(lead + '\n')) body = body.slice(lead.length).trimStart();
          row.append(element('p', 'discussion-body', body || '（没有正文）'));
          list.append(row);
          if (issue.comments > 0) replies.push(addReplies(row, issue));
        }
        nextPage = page + 1;
        more.hidden = page * threadsPerPage >= Math.min(data.total_count ?? data.items.length, 1000);
        button.textContent = '刷新留言';
        status.textContent = seen.size ? '已显示 ' + seen.size + ' 条留言。' : more.hidden ?
          '还没有留言，欢迎写下第一条。' : '本页没有匹配的留言，可以继续加载。';
        if (data.incomplete_results || data.total_count > 1000) {
          status.textContent = '这里只显示部分搜索结果，完整讨论请前往 GitHub 查看。';
        }
        await Promise.all(replies.map(loadReplies => loadReplies()));
      } catch (error) {
        status.textContent = problem(error, '留言');
        if (!seen.size) button.textContent = '重新加载留言';
      } finally { button.disabled = more.disabled = false; }
    }
    button.hidden = false;
    button.addEventListener('click', () => load(1));
    more.addEventListener('click', () => load(nextPage));
  }

  document.querySelectorAll('.discussion[data-thread]').forEach(init);
})();
