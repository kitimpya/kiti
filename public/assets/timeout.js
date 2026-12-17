// Limit waits for reads. Never replay a write on a slow connection.
export function withTimeout(request, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Connection timed out')), ms);
  });
  return Promise.race([request, deadline]).finally(() => clearTimeout(timer));
}
