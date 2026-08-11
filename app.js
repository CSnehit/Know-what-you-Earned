(function () {
  'use strict';

  const nowAtLoad = new Date();
  const monthYear = nowAtLoad.getFullYear();
  const monthIndex = nowAtLoad.getMonth();
  const monthName = new Intl.DateTimeFormat('en-IN', { month: 'long' }).format(nowAtLoad);
  const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const state = {
    weekdays: new Set([1, 2, 3, 4, 5]),
    dateOverrides: new Map(),
    cycleStartDay: 1,
    start: '09:00',
    end: '18:00',
  };

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));

  const incomeInput = $('#monthly-income');
  const startInput = $('#start-time');
  const endInput = $('#end-time');
  const cycleStartDayInput = $('#cycle-start-day');
  const calendarGrid = $('#calendar-grid');

  function localDateKey(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function dateForCycleDay(year, month, day) {
    const lastDay = new Date(year, month + 1, 0).getDate();
    return new Date(year, month, Math.min(day, lastDay));
  }

  function cycleBounds(reference = nowAtLoad) {
    const thisMonthStart = dateForCycleDay(reference.getFullYear(), reference.getMonth(), state.cycleStartDay);
    const baseMonthOffset = reference >= thisMonthStart ? 0 : -1;
    const baseDate = new Date(reference.getFullYear(), reference.getMonth() + baseMonthOffset, 1);
    const start = dateForCycleDay(baseDate.getFullYear(), baseDate.getMonth(), state.cycleStartDay);
    const nextMonth = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 1);
    const endExclusive = dateForCycleDay(nextMonth.getFullYear(), nextMonth.getMonth(), state.cycleStartDay);
    return { start, endExclusive, end: new Date(endExclusive.getFullYear(), endExclusive.getMonth(), endExclusive.getDate() - 1) };
  }

  function isWorkDate(date) {
    const override = state.dateOverrides.get(localDateKey(date));
    return typeof override === 'boolean' ? override : state.weekdays.has(date.getDay());
  }

  function income() {
    return Math.max(0, Number(incomeInput.value) || 0);
  }

  function timeToMinutes(time) {
    const [hours, minutes] = time.split(':').map(Number);
    return (hours * 60) + minutes;
  }

  function workMinutesPerDay() {
    const start = timeToMinutes(state.start);
    const end = timeToMinutes(state.end);
    if (start === end) return 1440;
    return end > start ? end - start : (1440 - start) + end;
  }

  function workDates() {
    const dates = [];
    const cycle = cycleBounds();
    for (let date = new Date(cycle.start); date < cycle.endExclusive; date.setDate(date.getDate() + 1)) {
      if (isWorkDate(date)) dates.push(new Date(date));
    }
    return dates;
  }

  function schedule() {
    const dates = workDates();
    const secondsPerDay = workMinutesPerDay() * 60;
    const totalSeconds = dates.length * secondsPerDay;
    const perSecond = totalSeconds > 0 ? income() / totalSeconds : 0;
    return { dates, secondsPerDay, totalSeconds, perSecond };
  }

  function shiftBounds(date) {
    const startMinutes = timeToMinutes(state.start);
    const duration = workMinutesPerDay();
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), Math.floor(startMinutes / 60), startMinutes % 60, 0, 0);
    const end = new Date(start.getTime() + duration * 60 * 1000);
    return { start, end };
  }

  function scheduledProgress(now) {
    const details = schedule();
    let elapsed = 0;
    let activeShift = null;
    let todayElapsed = 0;

    details.dates.forEach((date) => {
      const bounds = shiftBounds(date);
      const seconds = Math.max(0, Math.min(details.secondsPerDay, (now.getTime() - bounds.start.getTime()) / 1000));
      elapsed += seconds;
      if (now >= bounds.start && now < bounds.end) activeShift = bounds;
      if (date.getDate() === now.getDate() && date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear()) {
        todayElapsed = seconds;
      }
    });

    return { ...details, elapsed: Math.min(details.totalSeconds, elapsed), activeShift, todayElapsed };
  }

  function formatCurrency(value, digits = 2) {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(Number.isFinite(value) ? value : 0);
  }

  function formatCompactHours(minutes) {
    const hours = minutes / 60;
    return Number.isInteger(hours) ? `${hours}h` : `${hours.toFixed(1)}h`;
  }

  function setStep(step) {
    $$('.form-step').forEach((panel) => panel.classList.toggle('active', Number(panel.dataset.step) === step));
    $$('.step-tab').forEach((tab) => {
      const tabStep = Number(tab.dataset.stepTarget);
      tab.classList.toggle('active', tabStep === step);
      tab.classList.toggle('complete', tabStep < step);
      if (tabStep === step) tab.setAttribute('aria-current', 'step');
      else tab.removeAttribute('aria-current');
    });
    if (step === 2) renderCalendar();
    if (step === 3) updateReadySummary();
  }

  function updateIncomePreview() {
    const value = income();
    $('#annual-preview').textContent = formatCurrency(value * 12, 0);
    $('#daily-preview').textContent = formatCurrency(value * 12 / 365, 2);
    $('#ready-income').textContent = formatCurrency(value, 0);
    $$('.quick-values button').forEach((button) => button.classList.toggle('selected', Number(button.dataset.income) === value));
    updateReadySummary();
  }

  function renderCalendar() {
    const cycle = cycleBounds();
    const rangeFormatter = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    $('#calendar-month').textContent = `${rangeFormatter.format(cycle.start)} – ${rangeFormatter.format(cycle.end)}`;
    calendarGrid.replaceChildren();
    const firstDay = cycle.start.getDay();

    for (let blank = 0; blank < firstDay; blank += 1) {
      const spacer = document.createElement('span');
      spacer.className = 'calendar-day empty';
      spacer.setAttribute('aria-hidden', 'true');
      calendarGrid.appendChild(spacer);
    }

    for (let date = new Date(cycle.start); date < cycle.endExclusive; date.setDate(date.getDate() + 1)) {
      const dateCopy = new Date(date);
      const working = isWorkDate(date);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `calendar-day${working ? ' work' : ''}${localDateKey(date) === localDateKey(new Date()) ? ' today' : ''}`;
      const showMonth = localDateKey(date) === localDateKey(cycle.start) || date.getDate() === 1;
      button.textContent = showMonth ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(date) : String(date.getDate());
      button.setAttribute('role', 'gridcell');
      button.setAttribute('aria-pressed', String(working));
      button.setAttribute('aria-label', `${rangeFormatter.format(date)}, ${working ? 'working day' : 'day off'}`);
      button.addEventListener('click', () => {
        state.dateOverrides.set(localDateKey(dateCopy), !isWorkDate(dateCopy));
        renderCalendar();
      });
      calendarGrid.appendChild(button);
    }

    const count = workDates().length;
    $('#working-day-count').textContent = `${count} working day${count === 1 ? '' : 's'}`;
    updateReadySummary();
  }

  function syncWeekdayButtons() {
    $$('#weekday-picker button').forEach((button) => {
      const selected = state.weekdays.has(Number(button.dataset.weekday));
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });

    const values = [...state.weekdays].sort().join(',');
    const preset = values === '1,2,3,4,5' ? 'five' : values === '1,2,3,4,5,6' ? 'six' : values === '0,1,2,3,4,5,6' ? 'seven' : 'custom';
    $$('[data-week-preset]').forEach((button) => button.classList.toggle('selected', button.dataset.weekPreset === preset));
  }

  function updateReadySummary() {
    if (!$('#ready-schedule')) return;
    const details = schedule();
    const dayCount = details.dates.length;
    $('#ready-income').textContent = formatCurrency(income(), 0);
    $('#ready-schedule').textContent = `${dayCount} day${dayCount === 1 ? '' : 's'} · ${formatCompactHours(workMinutesPerDay())}/day`;
    $('#ready-rate').textContent = `${formatCurrency(details.perSecond, 6)}/sec`;
  }

  function selectSchedule(start, end) {
    state.start = start;
    state.end = end;
    startInput.value = start;
    endInput.value = end;
    $$('.schedule-option').forEach((option) => option.classList.toggle('selected', option.dataset.start === start && option.dataset.end === end));
    updateReadySummary();
  }

  function scheduleLabel() {
    const weekdays = [...state.weekdays].sort();
    let dayText = `${workDates().length} chosen days`;
    if (weekdays.join(',') === '1,2,3,4,5' && state.dateOverrides.size === 0) dayText = 'Mon–Fri';
    if (weekdays.join(',') === '1,2,3,4,5,6' && state.dateOverrides.size === 0) dayText = 'Mon–Sat';
    if (weekdays.length === 7 && state.dateOverrides.size === 0) dayText = 'Every day';
    const timeText = workMinutesPerDay() === 1440 ? '24 hours' : `${state.start}—${state.end}`;
    return `${dayText} · ${timeText}`;
  }

  function findNextShift(now) {
    const cycle = cycleBounds(now);
    for (let offset = 0; offset < 45; offset += 1) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      if (date < cycle.start || date >= cycle.endExclusive || !isWorkDate(date)) continue;
      const bounds = shiftBounds(date);
      if (bounds.start > now) return bounds;
    }
    return null;
  }

  function updateDashboardStatic() {
    const details = schedule();
    const cycle = cycleBounds();
    const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
    $('#schedule-label').textContent = scheduleLabel();
    $('#per-second').textContent = formatCurrency(details.perSecond, 6);
    $('#per-microsecond').textContent = formatCurrency(details.perSecond / 1000000, 12);
    $('#per-minute').textContent = formatCurrency(details.perSecond * 60, 2);
    $('#per-hour').textContent = formatCurrency(details.perSecond * 3600, 2);
    $('#month-start-label').textContent = shortDate.format(cycle.start);
    $('#month-end-label').textContent = shortDate.format(cycle.end);
    $('#today-date').textContent = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
    $('#timeline-start').textContent = workMinutesPerDay() === 1440 ? '00:00' : state.start;
    $('#timeline-end').textContent = workMinutesPerDay() === 1440 ? '24:00' : state.end;
    $('#month-card-title').textContent = `${shortDate.format(cycle.start)} – ${shortDate.format(cycle.end)}`;
    $('#summary-income').textContent = formatCurrency(income(), 0);
    $('#summary-days').textContent = `${details.dates.length} days`;
    $('#summary-hours').textContent = formatCompactHours(details.totalSeconds / 60);
    $('#summary-day-rate').textContent = formatCurrency(details.dates.length ? income() / details.dates.length : 0, 2);
    $('#summary-year').textContent = formatCurrency(income() * 12, 0);
  }

  function updateDashboard(now) {
    const progress = scheduledProgress(now);
    const earned = progress.elapsed * progress.perSecond;
    const fraction = progress.totalSeconds ? progress.elapsed / progress.totalSeconds : 0;
    const active = Boolean(progress.activeShift);
    const status = $('#work-status');

    $('#local-clock').textContent = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now);
    $('#total-earned').textContent = formatCurrency(earned, 6);
    $('#month-progress').style.width = `${Math.min(100, fraction * 100)}%`;
    $('#progress-percent').textContent = `${(fraction * 100).toFixed(1)}% of scheduled time`;
    $('#today-earned').textContent = formatCurrency(progress.todayElapsed * progress.perSecond, 2);

    status.classList.toggle('paused', !active);
    status.innerHTML = `<i></i> ${active ? 'Earning now' : 'Counter paused'}`;

    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayIsWorkday = today.getMonth() === monthIndex && isWorkDate(today);
    $('#today-pill').textContent = active ? 'On the clock' : todayIsWorkday ? 'Outside work hours' : 'Rest day';

    const dayFraction = progress.secondsPerDay ? progress.todayElapsed / progress.secondsPerDay : 0;
    $('#day-progress').style.width = `${Math.min(100, dayFraction * 100)}%`;
    $('#timeline-marker').style.left = `${Math.min(100, dayFraction * 100)}%`;

    if (active) {
      $('#next-shift').textContent = `Counting live now. Today's earning window ends at ${state.end === state.start ? 'midnight' : state.end}.`;
    } else {
      const next = findNextShift(now);
      $('#next-shift').textContent = next
        ? `Month-to-date earnings are included. Live counting resumes ${weekdayNames[next.start.getDay()]} at ${state.start}.`
        : `Month-to-date earnings are included. All scheduled work for ${monthName} is complete.`;
    }
  }

  function launchDashboard(event) {
    event.preventDefault();
    if (!income() || workDates().length === 0) {
      setStep(!income() ? 1 : 2);
      return;
    }

    $('#setup-view').classList.add('hidden');
    $('#dashboard-view').classList.remove('hidden');
    $('#edit-settings').classList.remove('hidden');
    updateDashboardStatic();
    updateDashboard(new Date());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  $$('[data-next-step]').forEach((button) => button.addEventListener('click', () => {
    if (Number(button.dataset.nextStep) === 2 && !income()) {
      incomeInput.focus();
      return;
    }
    setStep(Number(button.dataset.nextStep));
  }));
  $$('[data-prev-step]').forEach((button) => button.addEventListener('click', () => setStep(Number(button.dataset.prevStep))));
  $$('.step-tab').forEach((button) => button.addEventListener('click', () => setStep(Number(button.dataset.stepTarget))));

  $$('.quick-values button').forEach((button) => button.addEventListener('click', () => {
    incomeInput.value = button.dataset.income;
    updateIncomePreview();
  }));
  incomeInput.addEventListener('input', updateIncomePreview);

  $$('[data-week-preset]').forEach((button) => button.addEventListener('click', () => {
    const preset = button.dataset.weekPreset;
    state.weekdays = preset === 'five' ? new Set([1, 2, 3, 4, 5]) : preset === 'six' ? new Set([1, 2, 3, 4, 5, 6]) : new Set([0, 1, 2, 3, 4, 5, 6]);
    state.dateOverrides.clear();
    syncWeekdayButtons();
    renderCalendar();
  }));

  $$('#weekday-picker button').forEach((button) => button.addEventListener('click', () => {
    const day = Number(button.dataset.weekday);
    if (state.weekdays.has(day)) state.weekdays.delete(day);
    else state.weekdays.add(day);
    state.dateOverrides.clear();
    syncWeekdayButtons();
    renderCalendar();
  }));

  $$('.schedule-option').forEach((button) => button.addEventListener('click', () => selectSchedule(button.dataset.start, button.dataset.end)));
  [startInput, endInput].forEach((input) => input.addEventListener('input', () => selectSchedule(startInput.value || '09:00', endInput.value || '18:00')));
  cycleStartDayInput.addEventListener('change', () => {
    state.cycleStartDay = Number(cycleStartDayInput.value) || 1;
    state.dateOverrides.clear();
    renderCalendar();
  });

  $('#setup-form').addEventListener('submit', launchDashboard);
  $('#edit-settings').addEventListener('click', () => {
    $('#dashboard-view').classList.add('hidden');
    $('#setup-view').classList.remove('hidden');
    $('#edit-settings').classList.add('hidden');
    setStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  for (let day = 1; day <= 31; day += 1) {
    const option = document.createElement('option');
    option.value = String(day);
    option.textContent = String(day);
    cycleStartDayInput.appendChild(option);
  }
  cycleStartDayInput.value = String(state.cycleStartDay);
  syncWeekdayButtons();
  renderCalendar();
  updateIncomePreview();
  selectSchedule(state.start, state.end);

  let lastPaint = 0;
  function animationFrame(timestamp) {
    if (timestamp - lastPaint > 32) {
      if (!$('#dashboard-view').classList.contains('hidden')) updateDashboard(new Date());
      lastPaint = timestamp;
    }
    requestAnimationFrame(animationFrame);
  }
  requestAnimationFrame(animationFrame);
})();
