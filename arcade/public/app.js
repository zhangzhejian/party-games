// 谁在玩：每隔几秒问一次，更新页面上的人数。不加载这个文件，网站也能用。
const all = (selector) => document.querySelectorAll(selector);

async function poll() {
  if (!document.hidden) {
    try {
      const games = await (await fetch("/api/games", { cache: "no-store" })).json();
      const online = (id) => games[id]?.online ?? 0, sum = Object.keys(games).reduce((n, id) => n + online(id), 0);
      for (const el of all("[data-live]")) { el.hidden = !online(el.dataset.live); el.textContent = `${online(el.dataset.live)} 人在玩`; }
      for (const el of all("[data-online]")) el.textContent = online(el.dataset.online);
      for (const el of all("[data-row]")) el.hidden = !online(el.dataset.row);
      for (const el of all("[data-now]")) el.hidden = !sum;
      for (const el of all("[data-total]")) { el.hidden = !sum; el.textContent = `${sum} 人在玩`; }
      for (const el of all("[data-game]")) el.classList.toggle("down", !games[el.dataset.game]?.up);
    } catch { /* 平台正在重启，下一次再问 */ }
  }
  setTimeout(poll, 4000);
}
poll();

// 手机上一行放不下的时候，让选中的那一格露出来
for (const el of all(".pills [aria-current], nav [aria-current]")) {
  const row = el.parentElement;
  row.scrollLeft = el.offsetLeft - row.offsetLeft - (row.clientWidth - el.offsetWidth) / 2;
}

// 介绍页的画面：手机上滑动，电脑上点两边的箭头
const slides = document.querySelector("[data-slides]"), count = document.querySelector("[data-count]");
if (count) {
  const total = slides.children.length, now = () => Math.round(slides.scrollLeft / slides.clientWidth);
  slides.addEventListener("scroll", () => { count.textContent = `${now() + 1} / ${total}`; }, { passive: true });
  for (const b of all("[data-step]")) {
    b.addEventListener("click", () => slides.scrollTo({ left: ((now() + Number(b.dataset.step) + total) % total) * slides.clientWidth }));
  }
}
