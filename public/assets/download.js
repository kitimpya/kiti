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
    copy.querySelectorAll('[data-vote]').forEach(el => el.setAttribute('aria-pressed','false'));
    copy.querySelectorAll('img').forEach(img => { img.loading = 'eager'; });
    const footer = document.createElement('div');
    footer.style.cssText = 'padding:18px;font-size:14px;line-height:1.5;background:var(--panel-2);color:var(--soft)';
    footer.textContent = 'KITI · ' + stamp.toLocaleString('en-GB',{timeZone:'Africa/Nairobi'}) + ' EAT · Unofficial participant data only. Not election results or an opinion poll.';
    copy.append(footer);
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
