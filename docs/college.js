(() => {
  'use strict';
  const lab = document.querySelector('.practice[data-topic]');
  if (!lab) return;
  const output = lab.querySelector('output');

  function binary() {
    const bits = [...lab.querySelectorAll('[data-weight]')];
    const decimal = lab.querySelector('input');
    let value = 42;
    function show(number) {
      value = number;
      const terms = [];
      for (const bit of bits) {
        const weight = Number(bit.dataset.weight);
        const on = !!(value & weight);
        bit.setAttribute('aria-pressed', String(on));
        bit.querySelector('b').textContent = on ? '1' : '0';
        if (on) terms.push(weight);
      }
      decimal.removeAttribute('aria-invalid');
      output.textContent = terms.length ? terms.join(' + ') + ' = ' + value : '所有位都是 0，十进制值为 0。';
    }
    function set(number) {
      decimal.value = number;
      show(number);
    }
    bits.forEach(bit => bit.addEventListener('click', () => set(value ^ Number(bit.dataset.weight))));
    lab.querySelector('[data-clear]').addEventListener('click', () => set(0));
    decimal.addEventListener('input', () => {
      if (decimal.validity.valid) show(decimal.valueAsNumber);
      else {
        decimal.setAttribute('aria-invalid', 'true');
        output.textContent = '请输入 0 到 255 之间的整数。';
      }
    });
    decimal.addEventListener('keydown', e => {
      if (e.key === 'Escape') set(value);
    });
    set(value);
  }

  function calculus() {
    const slider = lab.querySelector('input');
    const hLabel = lab.querySelector('[data-h]');
    const secant = lab.querySelector('.plot-secant');
    const point = lab.querySelector('.plot-q');
    const description = lab.querySelector('desc');
    const fmt = number => String(Number(number.toFixed(4)));
    // 图中原点为 (96, 216)，横轴每单位 108，纵轴每单位 48。
    const X = x => 96 + 108 * x;
    const Y = y => 216 - 48 * y;
    function draw() {
      const h = slider.valueAsNumber;
      const x = 1 + h;
      const y = x * x;
      const slope = 2 + h;
      hLabel.textContent = fmt(h);
      point.style.display = secant.style.display = h === 0 ? 'none' : '';
      if (h === 0) {
        output.textContent = 'P、Q 重合，切线斜率 = 2';
        description.textContent = 'P、Q 在 (1, 1) 重合。此时没有割线，切线斜率为 2。';
        return;
      }
      point.setAttribute('transform', 'translate(' + X(x) + ' ' + Y(y) + ')');
      const end = Math.min(2.25, 1 + 3.25 / slope);
      secant.setAttribute('x1', X(1 - 1 / slope));
      secant.setAttribute('x2', X(end));
      secant.setAttribute('y2', Y(1 + slope * (end - 1)));
      output.textContent = '割线斜率 = ' + fmt(slope);
      description.textContent = 'P 为 (1, 1)，Q 为 (' + fmt(x) + ', ' + fmt(y) + ')，割线斜率为 ' + fmt(slope) + '，切线斜率为 2。';
    }
    slider.addEventListener('input', draw);
    draw();
  }

  function queue() {
    const slots = [...lab.querySelectorAll('.queue-slots li')];
    const enter = lab.querySelector('[data-enqueue]');
    const leave = lab.querySelector('[data-dequeue]');
    let items, next;
    function show(message) {
      slots.forEach((slot, i) => {
        slot.textContent = items[i] ?? '';
        slot.setAttribute('aria-hidden', String(i >= items.length));
      });
      enter.disabled = items.length === slots.length;
      leave.disabled = items.length === 0;
      enter.textContent = enter.disabled ? '队列已满' : '入队 ' + next;
      leave.textContent = leave.disabled ? '队列已空' : '出队 ' + items[0];
      output.textContent = message + (items.length ? '下一位出队的是 ' + items[0] + ' 号。' : '队列已空。');
    }
    function reset() {
      items = [1, 2, 3];
      next = 4;
      show('');
    }
    enter.addEventListener('click', () => {
      const added = next++;
      items.push(added);
      show(added + ' 号入队。');
    });
    leave.addEventListener('click', () => show(items.shift() + ' 号出队。'));
    lab.querySelector('[data-reset]').addEventListener('click', reset);
    reset();
  }

  if (lab.dataset.topic === 'intro') binary();
  if (lab.dataset.topic === 'calculus') calculus();
  if (lab.dataset.topic === 'structures') queue();
})();
