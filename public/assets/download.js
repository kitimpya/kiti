// Load the renderer only when someone requests an image.
let renderer;
function loadRenderer() {
  if (!renderer) {
    renderer = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js';
      script.integrity = 'sha384-ZZ1pncU3bQe8y31yfZdMFdSpttDoPmOZg2wguVK9almUodir1PghgT0eY7Mrty8H';
      script.crossOrigin = 'anonymous';
      script.onload = () => resolve(window.html2canvas);
      script.onerror = () => reject(Error('Image tool unavailable'));
      document.head.append(script);
    }).catch(error => { renderer = null; throw error; });
  }
  return renderer;
}

export async function download(button) {
  const card = button.closest('.card');
  const label = button.textContent;
  const copy = card.cloneNode(true);
  const title = copy.querySelector('h2')?.textContent || 'KITI';
  const stamp = new Date();
  button.disabled = true;
  button.textContent = 'Preparing…';
  try {
    copy.querySelectorAll('[data-jpg],.card-f,.feedback,[data-export-skip],.slot').forEach(el => el.remove());
    copy.querySelectorAll('[data-candidate]').forEach(row => row.hidden = false);
    copy.querySelectorAll('[data-vote]').forEach(el => el.setAttribute('aria-pressed','false'));
    copy.querySelectorAll('img').forEach(img => { img.loading = 'eager'; });
    const footer = document.createElement('div');
    footer.style.cssText = 'padding:18px;font-size:14px;line-height:1.5;background:var(--panel-2);color:var(--soft)';
    footer.textContent = 'KITI · ' + stamp.toLocaleString('en-GB',{timeZone:'Africa/Nairobi'}) + ' EAT · Unofficial participant data only. Not election results or an opinion poll.';
    copy.append(footer);
    const canvas = button.dataset.jpg === 'live-votes'
      ? await drawLiveVotes(copy, footer)
      : await renderCard(copy, card);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',0.94));
    if (!blob || blob.type !== 'image/jpeg') throw Error('Could not encode JPEG');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = ['KITI',button.dataset.jpg,title,stamp.toISOString().slice(0,19)].join('-').replace(/[^a-z0-9]+/gi,'-') + '.jpg';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url),60000);
  } finally { button.disabled = false; button.textContent = label; }
}

async function renderCard(copy, card) {
  const render = await loadRenderer();
  await document.fonts.ready;
  const holder = document.createElement('div');
  holder.inert = true;
  holder.style.cssText = 'position:absolute;left:-10000px;top:0;width:600px;pointer-events:none';
  copy.style.cssText = 'width:100%;margin:0;height:auto;max-height:none;overflow:visible';
  holder.append(copy);
  document.body.append(holder);
  let canvas;
  try {
    const scale = Math.min(2, 7800 / copy.offsetHeight);
    canvas = await render(copy,{scale, useCORS:true, backgroundColor:getComputedStyle(card).backgroundColor,
      windowWidth:document.documentElement.clientWidth, logging:false, imageTimeout:7000});
  } finally { holder.remove(); }
  return canvas;
}

// Draw from the snapshot so feed updates cannot mix rows and totals.
async function drawLiveVotes(copy, footer) {
  const rows = [...copy.querySelectorAll('.feed-item')];
  const canvas = document.createElement('canvas');
  canvas.width = 1440;
  canvas.height = 2 * (216 + Math.max(1, rows.length) * 84);
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.fillStyle = '#fbf8ef';
  ctx.fillRect(0, 0, 720, canvas.height / 2);
  function write(value, x, y, size, width, color = '#181724', align = 'left') {
    ctx.fillStyle = color;
    ctx.font = (size >= 17 ? 'bold ' : '') + size + 'px sans-serif';
    ctx.textAlign = align;
    ctx.fillText(value.trim(), x, y, width);
  }
  const read = (el, selector) => el.querySelector(selector)?.textContent || '';
  write(read(copy, 'h2'), 24, 42, 28, 420);
  write(read(copy, '.live-tot'), 696, 42, 20, 230, '#383641', 'right');
  write(read(copy, '#liveScope, .live-h + p'), 24, 76, 16, 672);
  if (!rows.length) write(read(copy, '.empty'), 24, 145, 18, 672);
  await Promise.all(rows.map(async (row, i) => {
    const y = 96 + i * 84;
    ctx.fillStyle = '#dedacf';
    ctx.fillRect(24, y, 672, 1);
    write(read(row, 'b'), 96, y + 34, 20, 430);
    write(read(row, 'small'), 96, y + 59, 15, 430, '#575365');
    write(read(row, '.vtag'), 696, y + 34, 17, 154,
      row.classList.contains('in') ? '#326617' : '#ae3228', 'right');
    write(read(row, 'time'), 696, y + 59, 15, 154, '#575365', 'right');
    const photo = row.querySelector('.avatar img');
    if (!photo) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = photo.src;
    try {
      await Promise.race([img.decode(), new Promise(resolve => setTimeout(resolve, 2500))]);
      if (img.naturalWidth) ctx.drawImage(img, 24, y + 14, 56, 56);
    } catch { /* Missing or blocked portraits must not prevent export. */ }
  }));
  const bottom = canvas.height / 2;
  const [stamp, note] = footer.textContent.split(' EAT · ');
  write(stamp + ' EAT', 24, bottom - 66, 17, 672);
  write(note, 24, bottom - 34, 15, 672, '#575365');
  return canvas;
}
