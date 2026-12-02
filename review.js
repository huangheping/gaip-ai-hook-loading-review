(() => {
  const hook = window.__GAIP_AI_HOOK__;
  const title = '保障规划入门';
  const questions = ['这门课主要讲什么？', '这门课适合哪些学习者？', '学完后可以掌握哪些知识？'];
  const catAsset = './src/components/ai-hook/assets/';
  const catSettings = {
    loadingPresentation: 'cat',
    loadingStatusAppearance: 'question-row',
    expandLoadingPanel: true,
    loadingArtwork: {
      animatedSrc: catAsset + 'loading-cat-typing.webp?v=03611f1d1b63',
      stillSrc: catAsset + 'loading-cat-typing-still.webp?v=3f51aa47cf57',
    },
  };
  const newsTitles = [
    "企业主传承讨论前置，信托架构更强调治理规则",
    "港股高股息资产企稳，中等久期债券关注度回升",
    "海外教育家庭重新评估学费币种与保障安排",
    "大额保单配置回归家庭流动性管理视角",
    "海外房产持有成本分化，租金收益测算需更新",
    "油价波动再度牵动通胀预期，防御资产需求升温",
  ];
  const versions = {
    long: {name: '光带', settings: {loadingPresentation: 'progress'}},
    agent: {name: 'Agent 点阵', settings: {loadingPresentation: 'agent'}},
    cat: {name: '打字猫', settings: {...catSettings, showLoadingTips: false}},
    'cat-news': {name: '打字猫 + News', settings: {...catSettings, loadingNewsTitles: newsTitles}},
  };

  const demoFeedback = document.getElementById('demo-feedback');
  const delay = (milliseconds) => new Promise(resolve => window.setTimeout(resolve, milliseconds));
  for (const [id, version] of Object.entries(versions)) {
    const stage = document.querySelector('[data-demo-slot="' + id + '"]');
    if (!stage) continue;
    const button = hook.create({
      label: '体验约 12 秒加载',
      variant: 'text',
      title,
    });
    stage.append(button);
    button.setAttribute('data-ai-hook-loading-example', id);
    button.setAttribute('aria-label', version.name + '，体验约 12 秒加载');

    hook.attach(button, {
      ...version.settings,
      loadingTitle: title,
      async getContent() {
        await delay(12000);
        return {title, questions};
      },
      async onSelect(question) {
        const panel = document.getElementById(button.getAttribute('aria-controls'));
        await delay(650);
        if (!panel?.isConnected) return {ok: false};

        demoFeedback.textContent = '已选择：' + question;
        if (panel.contains(document.activeElement)) button.focus({preventScroll: true});
        return {ok: true};
      },
    });
  }

  const copyButton = document.getElementById('copy-preference');
  if (!copyButton) return;
  const radios = [...document.querySelectorAll('input[name="preference"]')];
  const feedback = document.getElementById('review-feedback');
  const storageKey = 'gaip-ai-hook-loading-review.preference';
  let savedPreference;
  try {
    savedPreference = localStorage.getItem(storageKey);
  } catch {
    savedPreference = null;
  }

  function markPreference(value) {
    copyButton.disabled = false;
    feedback.textContent = '已选择「' + versions[value].name + '」。';
  }

  for (const radio of radios) {
    if (radio.value === savedPreference) {
      radio.checked = true;
      markPreference(radio.value);
    }

    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      try {
        localStorage.setItem(storageKey, radio.value);
      } catch {
        // The current selection remains available when storage is disabled.
      }
      markPreference(radio.value);
    });
  }

  copyButton.addEventListener('click', async () => {
    const selection = radios.find(radio => radio.checked);
    if (!selection) return;
    const choice = '我选择「' + versions[selection.value].name + '」作为 AI 挂点的等待方案。';
    try {
      await navigator.clipboard.writeText(choice);
      if (selection.checked) feedback.textContent = '已复制「' + versions[selection.value].name + '」的选择。';
    } catch {
      if (selection.checked) feedback.textContent = choice;
    }
  });
})();
