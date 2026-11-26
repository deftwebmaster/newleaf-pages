import { maxHostPresets } from '../core/storage.js';
import { card, escape, heading, icon, list, prefersReducedMotion, readingSection, shareButton } from '../core/ui.js';
import { mountShareTimer, shareTimer, shareTimerSettings, useShareTimerSettings } from './share-timer.js';

const deck = { category: 'all', style: 'all', remaining: [], history: [], index: -1 };
const currentTopic = () => deck.history[deck.index];
const topicRoute = topic => `meeting-spark/topic/${topic.id}`;

function hostTopicLink(topic) {
  return `<a class="button secondary" href="#/meeting-spark/host/${escape(topic.id)}"
    aria-label="Host ${escape(topic.title)} in Meeting Spark">${icon('people')} Host this topic</a>`;
}

function topicLabel(library, topic) {
  return [topic.label, library.categories[topic.category], library.styles[topic.style]].filter(Boolean).join(' · ');
}

function saveTopicButton(topic, state) {
  const route = topic ? topicRoute(topic) : '';
  return `<button class="button secondary" type="button" data-action="favorite" data-key="${escape(route)}"
    aria-pressed="${Boolean(route && state.favorites.includes(route))}" ${topic ? '' : 'disabled'}>${icon('heart')} Save topic</button>`;
}

function savedTopics(library, state) {
  const saved = library.topics.filter(topic => state.favorites.includes(topicRoute(topic)));
  return { title: 'Saved Meeting Spark topics', html: `<article class="reading meeting-spark">
    ${heading({ title: 'Saved topics', back: '#/meeting-spark', backLabel: 'Meeting Spark' })}
    ${saved.length ? `<ul class="card-grid plain-list">${saved.map(topic => `<li class="spark-saved-topic">
      ${card({ href: `#/${topicRoute(topic)}`, title: topic.title, description: topicLabel(library, topic), symbol: 'people' })}
      ${hostTopicLink(topic)}</li>`).join('')}</ul>` :
      '<p class="panel empty">Tap Save topic on any Meeting Spark card to find it here.</p>'}
    </article>` };
}

function sharedTopic(library, topic, state) {
  return { title: topic.title, shareTitle: topic.title, html: `<article class="reading meeting-spark">
    ${heading({ title: topic.title, kicker: topicLabel(library, topic), back: '#/meeting-spark', backLabel: 'Meeting Spark' })}
    <div class="actions reading-actions">${saveTopicButton(topic, state)}${shareButton('Share topic')}${hostTopicLink(topic)}</div>
    ${readingSection('Opening', `<p class="spark-opening">${escape(topic.opening)}</p>`)}
    ${readingSection('Follow-up questions', list(topic.questions))}
    <a class="button secondary" href="#/meeting-spark/saved">${icon('heart')} Saved topics</a>
    </article>` };
}

function chooseTopics(library) {
  return library.topics.filter(topic =>
    (deck.category === 'all' || topic.category === deck.category)
    && (deck.style === 'all' || topic.style === deck.style));
}

function resetDeck(category, style, topic) {
  Object.assign(deck, { category, style, remaining: [], history: topic ? [topic] : [], index: topic ? 0 : -1 });
}

function advance(pool) {
  if (!pool.length) return;
  if (deck.index < deck.history.length - 1) {
    deck.index++;
    return;
  }
  if (!deck.remaining.length) deck.remaining = [...pool];
  const choices = deck.remaining.length > 1
    ? deck.remaining.filter(topic => topic.id !== currentTopic()?.id) : deck.remaining;
  const topic = choices[Math.floor(Math.random() * choices.length)];
  deck.remaining = deck.remaining.filter(item => item.id !== topic.id);
  if (deck.history.length >= pool.length) deck.history.shift();
  deck.history.push(topic);
  deck.index = deck.history.length - 1;
}

function selectFilter(key, label, any, values) {
  return `<label class="field"><span>${label}</span><select name="spark-${key}">
    <option value="all" ${deck[key] === 'all' ? 'selected' : ''}>${any}</option>
    ${Object.entries(values).map(([id, title]) =>
      `<option value="${escape(id)}" ${deck[key] === id ? 'selected' : ''}>${escape(title)}</option>`).join('')}
  </select></label>`;
}

function flipTopic(view, outgoing, direction) {
  const turn = degrees => `rotateY(${direction * degrees}deg) scale(.96)`;
  outgoing.removeAttribute('id');
  outgoing.classList.add('spark-topic-outgoing');
  outgoing.setAttribute('aria-hidden', 'true');
  outgoing.inert = true;
  view.after(outgoing);

  const exit = outgoing.animate([
    { opacity: 1, transform: 'none' },
    { opacity: 0, transform: turn(-84) },
  ], { duration: 135, easing: 'cubic-bezier(.5, .05, .85, .5)' });
  const enter = view.animate([
    { opacity: 0, transform: turn(84) },
    { opacity: 1, transform: 'none' },
  ], { delay: 110, duration: 205, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'backwards' });
  exit.addEventListener('finish', () => outgoing.remove(), { once: true });
  return () => {
    exit.cancel();
    enter.cancel();
    outgoing.remove();
  };
}

function mountDeck(root, library, copy, host, storage, requestedTopic) {
  const view = root.querySelector('#spark-topic');
  const count = root.querySelector('#spark-count');
  const status = root.querySelector('#spark-status');
  const next = root.querySelector('[data-spark-next]');
  const previous = root.querySelector('[data-spark-previous]');
  const copyButton = root.querySelector('[data-spark-copy]');
  const save = root.querySelector('[data-action="favorite"]');
  const share = root.querySelector('[data-action="share"]');
  let pool;
  let stopFlip;

  function display(announce = false, direction = 0) {
    stopFlip?.();
    stopFlip = null;
    const outgoing = direction && typeof view.animate === 'function' && !prefersReducedMotion()
      ? view.cloneNode(true) : null;
    const topic = currentTopic();
    view.innerHTML = topic ? `
      <p class="eyebrow">${escape(topicLabel(library, topic))}</p>
      <h3>${escape(topic.title)}</h3>
      <p class="spark-opening">${escape(topic.opening)}</p>
      ${host ? `<details class="spark-followups"><summary>Follow-up questions</summary>${list(topic.questions)}</details>` : list(topic.questions)}` :
      '<p>No topics match. Try another category or style.</p>';
    count.textContent = `${pool.length} ${pool.length === 1 ? 'topic' : 'topics'}`;
    next.disabled = pool.length < 2;
    previous.disabled = deck.index < 1;
    copyButton.disabled = share.disabled = save.disabled = !topic;
    save.dataset.key = topic ? topicRoute(topic) : '';
    save.setAttribute('aria-pressed', String(Boolean(topic && storage.state.favorites.includes(topicRoute(topic)))));
    share.dataset.shareRoute = topic ? `/${topicRoute(topic)}` : '';
    share.dataset.shareTitle = topic?.title ?? '';
    if (announce) status.textContent = topic ? `Topic: ${topic.title}.` : 'No topics match.';
    if (outgoing) stopFlip = flipTopic(view, outgoing, direction);
  }

  const categorySelect = root.querySelector('[name="spark-category"]');
  const styleSelect = root.querySelector('[name="spark-style"]');
  function applyFilters(category, style, topic, announce = true) {
    category = Object.hasOwn(library.categories, category) ? category : 'all';
    style = Object.hasOwn(library.styles, style) ? style : 'all';
    if (topic && ((category !== 'all' && topic.category !== category) || (style !== 'all' && topic.style !== style))) {
      category = style = 'all';
    }
    resetDeck(category, style, topic);
    pool = chooseTopics(library);
    if (topic) deck.remaining = pool.filter(item => item !== topic);
    else advance(pool);
    categorySelect.value = category;
    styleSelect.value = style;
    display(announce);
  }
  const changeFilters = () => applyFilters(categorySelect.value, styleSelect.value);
  categorySelect.addEventListener('change', changeFilters);
  styleSelect.addEventListener('change', changeFilters);
  next.addEventListener('click', () => {
    advance(pool);
    display(true, 1);
  });
  previous.addEventListener('click', () => {
    if (deck.index > 0) deck.index--;
    display(true, -1);
    if (previous.disabled) next.focus();
  });
  copyButton.addEventListener('click', () => {
    const topic = currentTopic();
    if (!topic) return;
    const title = [topic.label, topic.title].filter(Boolean).join(' · ');
    const prompts = topic.questions.map(question => `• ${question}`).join('\n');
    copy(`${title}\n\n${topic.opening}\n\n${prompts}`, 'Topic copied.', copyButton);
  });

  if (requestedTopic || !currentTopic()) applyFilters(deck.category, deck.style, requestedTopic, false);
  else {
    pool = chooseTopics(library);
    display();
  }
  return applyFilters;
}

function presetOptions(presets) {
  return '<option value="">Choose a preset</option>' +
    presets.map(preset => `<option value="${escape(preset.name)}">${escape(preset.name)}</option>`).join('');
}

function hostPresets(presets) {
  return `<details class="spark-host-options"><summary>Host presets</summary>
    <div class="spark-presets">
      <label class="field"><span>Saved presets</span><select name="host-preset">${presetOptions(presets)}</select></label>
      <div class="actions">
        <button class="button secondary" type="button" data-use-preset disabled>Use preset</button>
        <button class="button quiet" type="button" data-remove-preset disabled>Remove preset</button>
      </div>
      <form class="spark-save-preset">
        <label class="field"><span>Preset name</span><input name="preset-name" maxlength="40" autocomplete="off" required></label>
        <button class="button secondary" type="submit">Save current setup</button>
      </form>
      <p class="muted" role="status"></p>
    </div></details>`;
}

function mountHostPresets(root, storage, timerPanel, applyFilters) {
  const presets = root.querySelector('.spark-presets');
  const select = presets.querySelector('select');
  const use = presets.querySelector('[data-use-preset]');
  const remove = presets.querySelector('[data-remove-preset]');
  const form = presets.querySelector('form');
  const nameField = form.elements.namedItem('preset-name');
  const submit = form.querySelector('button');
  const status = presets.querySelector('[role="status"]');
  const stored = () => storage.state.preferences.hostPresets;
  const selected = () => stored().find(preset => preset.name === select.value);
  let busy = false;
  function controls() {
    use.disabled = remove.disabled = busy || !selected();
    submit.disabled = busy;
  }
  async function storePresets(updated, name, message) {
    busy = true;
    controls();
    try {
      await storage.update({ preferences: { hostPresets: updated } });
      select.innerHTML = presetOptions(stored());
      select.value = name;
      nameField.value = name;
      status.textContent = storage.persistent ? message : 'Presets are available for this visit.';
    } catch {
      status.textContent = 'The preset change could not be saved.';
    } finally {
      busy = false;
      controls();
    }
  }
  select.addEventListener('change', controls);
  use.addEventListener('click', () => {
    const preset = selected();
    if (!preset) return;
    if (!useShareTimerSettings(timerPanel, preset)) {
      status.textContent = 'Finish or reset the current share before switching presets.';
      return;
    }
    applyFilters(preset.category, preset.style);
    nameField.value = preset.name;
    status.textContent = `Using ${preset.name}.`;
  });
  remove.addEventListener('click', () =>
    storePresets(stored().filter(preset => preset.name !== select.value), '', 'Preset removed.'));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (busy) return;
    const name = nameField.value.trim();
    if (!name) {
      status.textContent = 'Enter a name for the preset.';
      nameField.focus();
      return;
    }
    const index = stored().findIndex(preset => preset.name.toLowerCase() === name.toLowerCase());
    if (index === -1 && stored().length >= maxHostPresets) {
      status.textContent = 'Remove a preset before adding another.';
      return;
    }
    const updated = [...stored()];
    const preset = { name, ...shareTimerSettings(), category: deck.category, style: deck.style };
    if (index === -1) updated.push(preset);
    else updated[index] = preset;
    storePresets(updated, name, index === -1 ? 'Preset saved.' : 'Preset updated.');
  });
}

export function meetingSpark({ content, parts, state }) {
  const library = content.meetingSpark;
  if (!library) return null;
  if (parts.length === 1 && parts[0] === 'saved') return savedTopics(library, state);
  if (parts.length === 2 && parts[0] === 'topic') {
    const topic = library.topics.find(item => item.id === parts[1]);
    return topic ? sharedTopic(library, topic, state) : null;
  }
  const host = parts.length <= 2 && parts[0] === 'host';
  const requested = host && parts[1] ? library.topics.find(item => item.id === parts[1]) : null;
  if (host && parts[1] && !requested) return null;
  if (parts.length && !host) return null;
  const next = `<button class="button" type="button" data-spark-next>Next topic ${icon('arrow')}</button>`;
  const topicActions = `<button class="button secondary" type="button" data-spark-previous>${icon('back')} Previous</button>
    <button class="button secondary" type="button" data-spark-copy>${icon('copy')} Copy topic</button>
    ${saveTopicButton(null, state)}${shareButton('Share topic')}`;
  const saved = `<a class="button secondary" href="#/meeting-spark/saved">${icon('heart')} Saved topics</a>`;
  const filters = `<div class="spark-filters">
      ${selectFilter('category', 'Category', 'All', library.categories)}
      ${selectFilter('style', 'Style', 'Any style', library.styles)}
    </div>`;
  const count = '<p class="spark-count muted" id="spark-count"></p>';
  const topic = `<div class="spark-topic-stack"><div class="spark-topic" id="spark-topic"></div></div>
    <p class="sr-only" id="spark-status" role="status"></p>`;
  return {
    title: host ? 'Meeting Spark Host Mode' : 'Meeting Spark',
    html: `<article class="reading meeting-spark${host ? ' spark-host' : ''}">
      ${host ? heading({ title: 'Host Mode', back: '#/meeting-spark', backLabel: 'Exit host mode' }) :
        heading({ title: 'Meeting Spark', intro: 'Pick a topic for your group and keep track of share time.',
          back: '#/toolkit', backLabel: 'Sponsor Toolkit' })}
      ${host ? `
      <div class="spark-host-toolbar">
        ${shareTimer({ host })}
        ${next}
      </div>
      <section class="reading-section spark-deck" aria-labelledby="spark-deck-title">
        <h2 id="spark-deck-title" class="sr-only">Meeting topic</h2>
        ${topic}
        <div class="actions spark-topic-actions">${topicActions}</div>
        <details class="spark-host-options"><summary>Topic filters</summary>${filters}${count}</details>
        ${hostPresets(state.preferences.hostPresets)}
        <div class="actions spark-topic-actions">${saved}</div>
      </section>` : `
      <div class="actions spark-mode-switch"><a class="button secondary" href="#/meeting-spark/host">${icon('people')} Host Mode</a>${saved}</div>
      <div class="spark-layout">
        <section class="reading-section spark-deck" aria-labelledby="spark-deck-title">
          <div class="spark-deck-heading">
            <h2 id="spark-deck-title">Meeting topic</h2>
            <button class="button quiet spark-timer-jump" type="button" data-spark-jump>
              ${icon('clock')} Share timer
            </button>
          </div>
          ${filters}${count}${topic}
          <div class="actions spark-topic-actions">${next}${topicActions}</div>
        </section>
        ${shareTimer()}
      </div>`}
    </article>`,
    mount(root, copy, storage, { navigate }) {
      const timerPanel = root.querySelector('#spark-timer');
      mountShareTimer(timerPanel);
      const applyFilters = mountDeck(root, library, copy, host, storage, navigate ? requested : null);
      if (host) mountHostPresets(root, storage, timerPanel, applyFilters);
      root.querySelector('[data-spark-jump]')?.addEventListener('click', () => {
        root.querySelector('#spark-timer').scrollIntoView({ block: 'start' });
        root.querySelector('#spark-timer-title').focus({ preventScroll: true });
      });
    },
  };
}
